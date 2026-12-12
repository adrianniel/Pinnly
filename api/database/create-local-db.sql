-- Pinnly's local development database, on the MariaDB server at 127.0.0.1:3307.
-- Run once in SQLyog, connected as root. Put the same password in
-- api/.env (DATABASE_URL), in place of CHANGE_ME.
--
-- pinnly_app gets everything on pinnly_dev, and Prisma's shadow database
-- (prisma migrate dev makes and drops a scratch database to check migrations).

CREATE DATABASE IF NOT EXISTS pinnly_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'pinnly_app'@'localhost' IDENTIFIED BY 'CHANGE_ME';
CREATE USER IF NOT EXISTS 'pinnly_app'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME';

GRANT ALL PRIVILEGES ON pinnly_dev.* TO 'pinnly_app'@'localhost';
GRANT ALL PRIVILEGES ON pinnly_dev.* TO 'pinnly_app'@'127.0.0.1';
-- The shadow database: prisma migrate dev needs to create one, so it may
-- create databases. Local only; Hostinger never runs migrate dev.
GRANT CREATE, DROP ON *.* TO 'pinnly_app'@'localhost';
GRANT CREATE, DROP ON *.* TO 'pinnly_app'@'127.0.0.1';

FLUSH PRIVILEGES;
