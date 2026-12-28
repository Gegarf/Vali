package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"log"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
)

func (a *App) mailWorker(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			a.mailTick(ctx)
		}
	}
}

func (a *App) mailTick(ctx context.Context) {
	defer func() {
		if e := recover(); e != nil {
			log.Printf("Erreur file SMTP: %v", e)
		}
	}()
	var cfg smtpSettings
	var name, generation string
	n := func() Row {
		a.mu.Lock()
		defer a.mu.Unlock()
		if ctx.Err() != nil {
			return nil
		}
		generation = a.cfg.DataDir
		cfg = a.cfg.smtpSettings()
		if cfg.Host == "" {
			return nil
		}
		name = portalName(a.db)
		return a.nextNotification()
	}()
	if n == nil {
		return
	}
	attempts := num(n["attempts"]) + 1
	err := sendMail(cfg, n, name)
	a.mu.Lock()
	defer a.mu.Unlock()
	// Un import a pu remplacer la base pendant l'envoi.
	if generation != a.cfg.DataDir {
		return
	}
	if err == nil {
		run(a.db, "UPDATE notifications SET status='sent',attempts=?,sent_at=?,last_error='' WHERE id=?", attempts, now(), n["id"])
	} else {
		status := "pending"
		if attempts >= 5 {
			status = "failed"
		}
		run(a.db, "UPDATE notifications SET status=?,attempts=?,last_error=?,next_attempt=? WHERE id=? AND status='pending'", status, attempts, "Échec SMTP (vérifier les paramètres et le serveur)", unix()+attempts*300, n["id"])
		log.Print("Envoi SMTP échoué (paramètres ou connexion à vérifier)")
	}
}

// Every delivery receives a reusable, independent link. Pending mail cannot
// create access for a project whose access has been cut.
func (a *App) nextNotification() Row {
	if a.cfg.PublicURL == "" {
		return nil
	}
	return transact(a.db, func(q Store) any {
		n := first(q, `SELECT n.id,n.project_id,n.email,n.attempts,n.document_id,n.kind,p.name AS project,d.name AS doc
		 FROM notifications n JOIN projects p ON p.id=n.project_id JOIN documents d ON d.id=n.document_id
		 WHERE n.status='pending' AND n.next_attempt<=? AND p.access_enabled=1 AND n.email=p.email AND NOT `+reviewLockedSQL+` ORDER BY n.id LIMIT 1`, unix())
		if n == nil {
			return Row(nil)
		}
		link := a.createClientLink(q, num(n["project_id"]))
		n["subject"], n["body"] = emailTemplates(q).message(str(n["kind"]))
		n["organisation"] = studioName(q)
		n["link"] = fmt.Sprintf("%s?document=%d", str(link["link"]), num(n["document_id"]))
		return n
	}).(Row)
}

type EmailTemplates struct {
	DocumentSubject string `json:"document_subject"`
	DocumentBody    string `json:"document_body"`
	ReminderSubject string `json:"reminder_subject"`
	ReminderBody    string `json:"reminder_body"`
}

func (t EmailTemplates) message(kind string) (string, string) {
	if kind == "reminder" {
		return t.ReminderSubject, t.ReminderBody
	}
	return t.DocumentSubject, t.DocumentBody
}

func emailTemplates(q Store) EmailTemplates {
	t := EmailTemplates{
		DocumentSubject: "{portail} — Nouveau document : {document}",
		DocumentBody:    "Bonjour,\n\nUn nouveau document est disponible pour votre projet « {projet} » : {document}.\n\nVous pouvez le relire ici :\n{lien}\n\n{organisation}",
		ReminderSubject: "{portail} — Relance de relecture : {document}",
		ReminderBody:    "Bonjour,\n\nNous vous invitons à terminer la relecture du document « {document} » pour le projet « {projet} ».\n\nVotre lien privé :\n{lien}\n\n{organisation}",
	}
	if row := first(q, "SELECT value FROM settings WHERE key='email_templates'"); row != nil {
		must(json.Unmarshal([]byte(str(row["value"])), &t))
	}
	return t
}

func renderMail(n Row, name string) (string, string) {
	replace := strings.NewReplacer("{organisation}", str(n["organisation"]), "{portail}", name, "{projet}", str(n["project"]), "{document}", str(n["doc"]), "{lien}", str(n["link"]))
	subject := strings.NewReplacer("\r", " ", "\n", " ").Replace(replace.Replace(str(n["subject"])))
	message := replace.Replace(str(n["body"]))
	return subject, message
}

func sendMail(c smtpSettings, n Row, name string) error {
	subject, message := renderMail(n, name)
	return sendSMTP(c, str(n["email"]), subject, message)
}

func sendSMTP(c smtpSettings, recipient, subject, message string) error {
	from, err := mail.ParseAddress(c.From)
	if err != nil {
		return err
	}
	to, err := mail.ParseAddress(recipient)
	if err != nil {
		return err
	}
	address := net.JoinHostPort(c.Host, c.Port)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	deadline, _ := ctx.Deadline()
	d := net.Dialer{}
	config := &tls.Config{ServerName: c.Host, MinVersion: tls.VersionTLS12}
	conn, err := d.DialContext(ctx, "tcp", address)
	if err != nil {
		return err
	}
	defer conn.Close()
	if err = conn.SetDeadline(deadline); err != nil {
		return err
	}
	if c.Mode == "tls" {
		conn = tls.Client(conn, config)
	}
	client, err := smtp.NewClient(conn, c.Host)
	if err != nil {
		return err
	}
	defer client.Close()
	if c.Mode != "tls" {
		if ok, _ := client.Extension("STARTTLS"); !ok {
			return fmt.Errorf("STARTTLS indisponible")
		}
		if err = client.StartTLS(config); err != nil {
			return err
		}
	}
	if c.User != "" {
		if err = client.Auth(smtp.PlainAuth("", c.User, c.Password, c.Host)); err != nil {
			return err
		}
	}
	if err = client.Mail(from.Address); err != nil {
		return err
	}
	if err = client.Rcpt(to.Address); err != nil {
		return err
	}
	writer, err := client.Data()
	if err != nil {
		return err
	}
	if _, err = fmt.Fprintf(writer, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n", from.String(), to.String(), mime.QEncoding.Encode("UTF-8", subject), time.Now().Format(time.RFC1123Z)); err != nil {
		return err
	}
	qp := quotedprintable.NewWriter(writer)
	if _, err = qp.Write([]byte(message)); err != nil {
		return err
	}
	if err = qp.Close(); err != nil {
		return err
	}
	if err = writer.Close(); err != nil {
		return err
	}
	// DATA has been acknowledged. A disconnect or a failure during QUIT
	// must not put an already accepted message back in the queue.
	if quitDeadline := time.Now().Add(time.Second); quitDeadline.Before(deadline) {
		_ = conn.SetDeadline(quitDeadline)
	}
	_ = client.Quit()
	return nil
}
