-- AlterTable
ALTER TABLE `User` ADD COLUMN `role` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
    ADD COLUMN `status` ENUM('ACTIVE', 'WARNED', 'SUSPENDED', 'BANNED') NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN `suspendedUntil` DATETIME(3) NULL,
    ADD COLUMN `verifiedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Purchase` ADD COLUMN `noteId` VARCHAR(30) NULL,
    ADD COLUMN `refundedAt` DATETIME(3) NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- Rows already there got a time to start from; from here on Prisma sets it.
ALTER TABLE `Purchase` MODIFY `updatedAt` DATETIME(3) NOT NULL;

-- AlterTable
ALTER TABLE `Report` ADD COLUMN `action` VARCHAR(500) NULL,
    ADD COLUMN `resolvedById` VARCHAR(30) NULL,
    ADD COLUMN `status` ENUM('OPEN', 'ESCALATED', 'REMOVED', 'DISMISSED') NOT NULL DEFAULT 'OPEN';

-- CreateIndex
CREATE INDEX `User_status_idx` ON `User`(`status`);

-- CreateIndex
CREATE INDEX `Purchase_noteId_idx` ON `Purchase`(`noteId`);

-- CreateIndex
CREATE INDEX `Purchase_status_createdAt_idx` ON `Purchase`(`status`, `createdAt`);

-- CreateIndex
CREATE INDEX `Report_status_createdAt_idx` ON `Report`(`status`, `createdAt`);

-- CreateIndex
CREATE INDEX `Report_resolvedById_idx` ON `Report`(`resolvedById`);

-- AddForeignKey
ALTER TABLE `Purchase` ADD CONSTRAINT `Purchase_noteId_fkey` FOREIGN KEY (`noteId`) REFERENCES `Note`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Report` ADD CONSTRAINT `Report_resolvedById_fkey` FOREIGN KEY (`resolvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

