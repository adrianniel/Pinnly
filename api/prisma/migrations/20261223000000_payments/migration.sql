-- Payments: where to pay, what came of it, and which side an extension is on.
ALTER TABLE `Purchase` ADD COLUMN `checkoutUrl` VARCHAR(1000) NULL,
    ADD COLUMN `deliveredAt` DATETIME(3) NULL,
    ADD COLUMN `method` VARCHAR(30) NULL,
    ADD COLUMN `paymentRef` VARCHAR(100) NULL,
    ADD COLUMN `refundRef` VARCHAR(100) NULL,
    ADD COLUMN `side` ENUM('TOP', 'RIGHT', 'BOTTOM', 'LEFT') NULL,
    ADD COLUMN `takenBackAt` DATETIME(3) NULL,
    ADD COLUMN `trouble` VARCHAR(200) NULL;

CREATE UNIQUE INDEX `Purchase_refundRef_key` ON `Purchase`(`refundRef`);
