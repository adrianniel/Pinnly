-- Refunds are sent by hand now: there is no provider reference to keep.
ALTER TABLE `Purchase` DROP INDEX `Purchase_refundRef_key`, DROP COLUMN `refundRef`;
