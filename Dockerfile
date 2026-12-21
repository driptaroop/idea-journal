FROM scratch
ARG TARGETARCH
COPY --chown=65532:65532 scripts/rootfs/ /
COPY --chown=0:0 --chmod=0555 build/release/idea-journal-linux-${TARGETARCH} /idea-journal
USER 65532:65532
ENV TMPDIR=/data
VOLUME ["/data"]
EXPOSE 8080
ENTRYPOINT ["/idea-journal"]
CMD ["-listen", "0.0.0.0:8080", "-data", "/data"]
