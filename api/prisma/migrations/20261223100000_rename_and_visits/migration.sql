-- AlterTable
ALTER TABLE `User` ADD COLUMN `oldUsername` VARCHAR(20) NULL,
    ADD COLUMN `renamedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Wall` ADD COLUMN `visitDay` CHAR(10) NULL,
    ADD COLUMN `visits` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `visitsToday` INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX `User_oldUsername_idx` ON `User`(`oldUsername`);

