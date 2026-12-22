-- AlterTable
ALTER TABLE `Note` ADD COLUMN `removedByTeam` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Session` ADD COLUMN `adminSince` DATETIME(3) NULL,
    ADD COLUMN `adminUntil` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `User` ADD COLUMN `totpLastStep` INTEGER NULL,
    ADD COLUMN `totpSecret` VARCHAR(64) NULL;

-- CreateTable
CREATE TABLE `AdminLog` (
    `id` VARCHAR(30) NOT NULL,
    `adminId` VARCHAR(30) NULL,
    `area` VARCHAR(20) NOT NULL,
    `action` VARCHAR(80) NOT NULL,
    `target` VARCHAR(255) NOT NULL,
    `detail` VARCHAR(1000) NULL,
    `userId` VARCHAR(30) NULL,
    `reportId` VARCHAR(30) NULL,
    `undo` JSON NULL,
    `undoneAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AdminLog_createdAt_idx`(`createdAt`),
    INDEX `AdminLog_userId_idx`(`userId`),
    INDEX `AdminLog_reportId_idx`(`reportId`),
    INDEX `AdminLog_adminId_idx`(`adminId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TeamNote` (
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
    `text` VARCHAR(240) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TeamNote_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TeamMessage` (
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
    `text` VARCHAR(700) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TeamMessage_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AdminLog` ADD CONSTRAINT `AdminLog_adminId_fkey` FOREIGN KEY (`adminId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeamNote` ADD CONSTRAINT `TeamNote_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeamMessage` ADD CONSTRAINT `TeamMessage_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

