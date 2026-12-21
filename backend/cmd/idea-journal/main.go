package main

import (
	"bytes"
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"example.com/idea-journal/internal/server"
	"golang.org/x/term"
)

//go:embed all:web
var assets embed.FS

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
func run() error {
	dir := flag.String("data", ".idea-journal", "installation data directory")
	addr := flag.String("listen", "127.0.0.1:8080", "HTTP address")
	reset := flag.Bool("reset-password", false, "reset owner password locally and revoke sessions")
	secure := flag.Bool("secure-cookie", false, "require HTTPS for session cookies behind a TLS proxy")
	flag.Parse()
	db, err := server.Open(*dir)
	if err != nil {
		return err
	}
	defer db.Close()
	if *reset {
		prompt := func(label string) ([]byte, error) {
			fmt.Fprint(os.Stderr, label)
			value, err := term.ReadPassword(int(os.Stdin.Fd()))
			fmt.Fprintln(os.Stderr)
			return value, err
		}
		first, err := prompt("New password: ")
		if err != nil {
			return err
		}
		second, err := prompt("Repeat password: ")
		if err != nil {
			return err
		}
		if !bytes.Equal(first, second) {
			return errors.New("passwords differ")
		}
		return server.ResetPassword(db, string(first))
	}
	web, err := fs.Sub(assets, "web")
	if err != nil {
		return err
	}
	handler, err := server.NewWithOptions(db, web, *dir, server.Options{SecureCookie: *secure})
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		return err
	}
	log.Printf("Listening on http://%s", listener.Addr())
	srv := http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 90 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	finished := make(chan error, 1)
	go func() { finished <- srv.Serve(listener) }()
	select {
	case err := <-finished:
		return err
	case <-ctx.Done():
		stop()
		drain, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		return srv.Shutdown(drain)
	}
}
