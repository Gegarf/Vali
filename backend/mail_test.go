package main

import (
	"bufio"
	"context"
	"crypto/tls"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestShutdownRecordsAcceptedSMTP(t *testing.T) {
	const child = "VALI_TEST_SMTP_SHUTDOWN"
	if os.Getenv(child) == "1" {
		os.Args = os.Args[:1]
		main()
		return
	}

	certServer := httptest.NewTLSServer(http.NotFoundHandler())
	cert := certServer.TLS.Certificates[0]
	certServer.Close()
	smtpListener, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{Certificates: []tls.Certificate{cert}})
	if err != nil {
		t.Fatal(err)
	}
	defer smtpListener.Close()
	receiving, accept := make(chan struct{}), make(chan struct{})
	defer func() {
		select {
		case <-accept:
		default:
			close(accept)
		}
	}()
	smtpDone := make(chan error, 1)
	go func() { smtpDone <- acceptTestMail(smtpListener, receiving, accept) }()

	root := t.TempDir()
	cfg := Config{DataDir: root, AdminPassword: "Mot-de-passe-Test-2026"}
	db := initDB(cfg)
	project := insert(db, "INSERT INTO projects(name,email,created_at) VALUES(?,?,?)", "Projet SMTP", "client@example.invalid", now())
	phase := insert(db, "INSERT INTO phases(project_id,name,position) VALUES(?,?,1)", project, "Étude")
	doc := insert(db, "INSERT INTO documents(phase_id,name,storage,pages,size,sha256,created_at) VALUES(?,?,?,?,?,?,?)", phase, "Plan", "test.pdf", 1, 1, digest("pdf"), now())
	run(db, "INSERT INTO notifications(project_id,document_id,email,kind,created_at) VALUES(?,?,?,'document',?)", project, doc, "client@example.invalid", now())
	must(db.Close())
	host, port, err := net.SplitHostPort(smtpListener.Addr().String())
	must(err)
	raw, err := json.Marshal(smtpSettings{Host: host, Port: port, Mode: "tls", From: "studio@example.invalid"})
	must(err)
	must(os.WriteFile(filepath.Join(root, "smtp.json"), raw, 0600))
	certPath := filepath.Join(t.TempDir(), "smtp-ca.pem")
	must(os.WriteFile(certPath, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: cert.Certificate[0]}), 0600))

	probe, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	httpAddress := probe.Addr().String()
	must(probe.Close())
	_, port, err = net.SplitHostPort(httpAddress)
	must(err)
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestShutdownRecordsAcceptedSMTP$")
	cmd.Env = append(cmd.Environ(), child+"=1", "SSL_CERT_FILE="+certPath, "DATA_DIR="+root,
		"HOST=127.0.0.1", "PORT="+port, "PUBLIC_URL=http://"+httpAddress, "ADMIN_PASSWORD=")
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	serverDone := make(chan struct{})
	var serverErr error
	go func() {
		serverErr = cmd.Wait()
		close(serverDone)
	}()
	defer func() {
		cancel()
		<-serverDone
	}()

	select {
	case <-receiving:
	case err := <-smtpDone:
		t.Fatalf("Serveur SMTP de test : %v", err)
	case <-serverDone:
		t.Fatalf("Vali a quitté avant l’envoi : %v", serverErr)
	case <-ctx.Done():
		t.Fatal("Vali n’a pas démarré l’envoi")
	}
	if err := cmd.Process.Signal(syscall.SIGTERM); err != nil {
		t.Fatal(err)
	}
	select {
	case <-serverDone:
		t.Fatalf("Vali a quitté avant la fin de l’envoi : %v", serverErr)
	case <-time.After(150 * time.Millisecond):
	}
	close(accept)
	select {
	case err := <-smtpDone:
		if err != nil {
			t.Fatal(err)
		}
	case <-ctx.Done():
		t.Fatal("Fin de session SMTP non observée")
	}
	select {
	case <-serverDone:
		if serverErr != nil {
			t.Fatal(serverErr)
		}
	case <-ctx.Done():
		t.Fatal("Vali n’a pas terminé son arrêt")
	}
	db = openExistingDB(root)
	defer db.Close()
	n := one(db, "SELECT status,attempts,sent_at FROM notifications")
	if n["status"] != "sent" || num(n["attempts"]) != 1 || n["sent_at"] == nil {
		t.Fatalf("Envoi accepté mais non enregistré : %v", n)
	}
}

func acceptTestMail(listener net.Listener, receiving chan<- struct{}, accept <-chan struct{}) error {
	conn, err := listener.Accept()
	if err != nil {
		return err
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(15 * time.Second))
	reader := bufio.NewReader(conn)
	reply := func(line string) error {
		_, err := fmt.Fprintf(conn, "%s\r\n", line)
		return err
	}
	if err := reply("220 Faux SMTP"); err != nil {
		return err
	}
	for _, step := range []struct{ command, response string }{
		{"EHLO ", "250 Faux SMTP"},
		{"MAIL FROM:", "250 Expéditeur accepté"},
		{"RCPT TO:", "250 Destinataire accepté"},
		{"DATA", "354 Envoyez le message"},
	} {
		line, err := reader.ReadString('\n')
		if err != nil {
			return err
		}
		if !strings.HasPrefix(line, step.command) {
			return fmt.Errorf("commande SMTP inattendue avant %s", step.command)
		}
		if err := reply(step.response); err != nil {
			return err
		}
	}
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return err
		}
		if line == ".\r\n" {
			break
		}
	}
	close(receiving)
	<-accept
	if err := reply("250 Message accepté"); err != nil {
		return err
	}
	line, err := reader.ReadString('\n')
	if err != nil {
		return err
	}
	if line != "QUIT\r\n" {
		return fmt.Errorf("commande QUIT attendue")
	}
	// Deliberately close without acknowledging QUIT.
	return nil
}
