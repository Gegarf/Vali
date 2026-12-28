package main

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

func samplePlan() []byte {
	var pdf bytes.Buffer
	pdf.WriteString("%PDF-1.4\n")
	offsets := []int{0}
	for i, obj := range []string{
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> >>",
	} {
		offsets = append(offsets, pdf.Len())
		fmt.Fprintf(&pdf, "%d 0 obj\n%s\nendobj\n", i+1, obj)
	}
	xref := pdf.Len()
	fmt.Fprintf(&pdf, "xref\n0 4\n0000000000 65535 f \n")
	for _, offset := range offsets[1:] {
		fmt.Fprintf(&pdf, "%010d 00000 n \n", offset)
	}
	fmt.Fprintf(&pdf, "trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", xref)
	return pdf.Bytes()
}

func TestAnnotatedExport(t *testing.T) {
	dir := t.TempDir()
	must(os.Mkdir(filepath.Join(dir, "pdf"), 0700))
	storage := "0123456789abcdef0123456789abcdef.pdf"
	original := samplePlan()
	path := filepath.Join(dir, "pdf", storage)
	must(os.WriteFile(path, original, 0600))
	remarks := []Row{
		{"page": 1, "x": 0.25, "y": 0.5, "number": 1, "author": "Client", "body": "Déplacer la cloison", "created_at": "2026-12-27T19:09:25.123Z", "edited_at": "2026-12-27T19:12:00Z"},
		{"page": 0, "number": 2, "body": "Avis général", "created_at": "date illisible"},
	}
	var output bytes.Buffer
	decisions := []Row{{"status": "acknowledged", "author": "Studio", "note": "Remarques prises en compte", "created_at": "2027-07-01T22:30:00Z"}}
	createAnnotatedPDF(context.Background(), bytes.NewReader(original), remarks, decisions, &output)
	ctx := context.Background()
	pdf, err := api.ReadAndValidate(ctx, bytes.NewReader(output.Bytes()), pdfConfiguration())
	if err != nil || pdf.PageCount != 1 {
		t.Fatalf("PDF annoté invalide : %v", err)
	}
	anns, err := api.Annotations(ctx, bytes.NewReader(output.Bytes()), nil, pdfConfiguration())
	if err != nil || len(anns[1][model.AnnText].Map) != 2 {
		t.Fatalf("annotation native absente : %v", err)
	}
	var pin, discussion bool
	for _, a := range anns[1][model.AnnText].Map {
		rect := a.Rectangle()
		// pdfcpu's annotation listing strips line breaks from the contents.
		comment := "27/12/2026 à 20:09Déplacer la cloisonModifiée : 27/12/2026 à 20:12"
		content := a.ContentString()
		pin = pin || (rect.LL.X == 138.75 && rect.LL.Y == 411 && strings.Contains(content, comment))
		discussion = discussion || (strings.Contains(content, comment) &&
			strings.Contains(content, "date illisibleAvis général") &&
			strings.Contains(content, "02/07/2027 à 00:30Remarques prises en compte"))
	}
	if !pin || !discussion {
		t.Fatal("repère ou discussion manquant dans le PDF annoté")
	}
	if saved, err := os.ReadFile(path); err != nil || !bytes.Equal(saved, original) {
		t.Fatal("le PDF original a été modifié")
	}
}

func TestRotatedAnnotationRect(t *testing.T) {
	attrs := &model.InheritedPageAttrs{MediaBox: types.NewRectangle(10, 20, 410, 220), CropBox: types.NewRectangle(110, 30, 310, 130), Rotate: 90}
	r := annotationRect(attrs, .25, .75)
	if r.LL.X != 250 || r.LL.Y != 45 {
		t.Fatalf("repère sur une page tournée ou recadrée incorrect : %v", r)
	}
}
