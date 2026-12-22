-- AlterTable
ALTER TABLE `Note` ADD COLUMN `approvedAt` DATETIME(3) NULL,
    ADD COLUMN `heldFor` VARCHAR(40) NULL;

-- AlterTable
ALTER TABLE `Wall` ADD COLUMN `teamClosed` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `teamClosedUntil` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `Feedback` (
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NULL,
    `kind` ENUM('SUGGESTION', 'PROBLEM', 'OTHER') NOT NULL,
    `message` VARCHAR(1000) NOT NULL,
    `page` VARCHAR(200) NOT NULL,
    `mayReply` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('NEW', 'READ', 'PLANNED', 'FIXED', 'CLOSED') NOT NULL DEFAULT 'NEW',
    `reply` VARCHAR(1000) NULL,
    `repliedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Feedback_userId_idx`(`userId`),
    INDEX `Feedback_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Announcement` (
    `id` VARCHAR(30) NOT NULL,
    `title` VARCHAR(60) NOT NULL,
    `body` VARCHAR(200) NOT NULL,
    `audience` ENUM('EVERYONE', 'FREE', 'PLUS') NOT NULL DEFAULT 'EVERYONE',
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Announcement_active_createdAt_idx`(`active`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SiteSettings` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `maintenance` BOOLEAN NOT NULL DEFAULT false,
    `signups` BOOLEAN NOT NULL DEFAULT true,
    `anonymous` BOOLEAN NOT NULL DEFAULT true,
    `blockedWords` JSON NOT NULL,
    `newAccountWait` INTEGER NOT NULL DEFAULT 0,
    `pinsPerHour` INTEGER NOT NULL DEFAULT 20,
    `extensionPrice` INTEGER NOT NULL DEFAULT 49,
    `revealPrice` INTEGER NOT NULL DEFAULT 99,
    `extensionReward` INTEGER NOT NULL DEFAULT 20,
    `revealReward` INTEGER NOT NULL DEFAULT 40,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Note_authorId_createdAt_idx` ON `Note`(`authorId`, `createdAt`);

-- DropIndex (the one above covers it)
DROP INDEX `Note_authorId_idx` ON `Note`;

-- CreateIndex
CREATE INDEX `Note_createdAt_idx` ON `Note`(`createdAt`);

-- AddForeignKey
ALTER TABLE `Feedback` ADD CONSTRAINT `Feedback_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

