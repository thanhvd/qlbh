# pg_dump cùng phiên bản với server (postgres:16) + gpg để mã hoá.
FROM postgres:16-alpine
RUN apk add --no-cache gnupg tzdata
COPY backup.sh restore-db.sh entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/*.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
