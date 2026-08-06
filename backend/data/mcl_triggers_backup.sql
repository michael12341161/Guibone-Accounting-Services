-- Backup of the mcl_* change-signal triggers, taken 2026-08-01 before removing
-- monitoring_change_log. Restoring these by hand needs DELIMITER handling because
-- each body is a BEGIN..END block. The simpler restore path is to revert the
-- short-circuit in backend/change_signal.php: monitoring_change_install() rebuilds
-- the table and every trigger automatically.

DROP TRIGGER IF EXISTS `mcl_announcements_ad`;
CREATE TRIGGER `mcl_announcements_ad` AFTER DELETE ON `announcements` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('announcements', 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_announcements_ai`;
CREATE TRIGGER `mcl_announcements_ai` AFTER INSERT ON `announcements` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('announcements', 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_announcements_au`;
CREATE TRIGGER `mcl_announcements_au` AFTER UPDATE ON `announcements` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('announcements', 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_appointment_ad`;
CREATE TRIGGER `mcl_appointment_ad` AFTER DELETE ON `appointment` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('appointment', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('appointment:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_appointment_ai`;
CREATE TRIGGER `mcl_appointment_ai` AFTER INSERT ON `appointment` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('appointment', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('appointment:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_appointment_au`;
CREATE TRIGGER `mcl_appointment_au` AFTER UPDATE ON `appointment` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('appointment', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('appointment:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('appointment:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('appointment:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('appointment:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_business_ad`;
CREATE TRIGGER `mcl_business_ad` AFTER DELETE ON `business` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('business', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('business:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_business_ai`;
CREATE TRIGGER `mcl_business_ai` AFTER INSERT ON `business` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('business', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('business:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_business_au`;
CREATE TRIGGER `mcl_business_au` AFTER UPDATE ON `business` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('business', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('business:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('business:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('business:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('business:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_certificates_ad`;
CREATE TRIGGER `mcl_certificates_ad` AFTER DELETE ON `certificates` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('certificates', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('certificates:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_certificates_ai`;
CREATE TRIGGER `mcl_certificates_ai` AFTER INSERT ON `certificates` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('certificates', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('certificates:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_certificates_au`;
CREATE TRIGGER `mcl_certificates_au` AFTER UPDATE ON `certificates` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('certificates', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('certificates:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('certificates:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('certificates:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('certificates:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_client_ad`;
CREATE TRIGGER `mcl_client_ad` AFTER DELETE ON `client` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('client', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:u', COALESCE(OLD.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_client_ai`;
CREATE TRIGGER `mcl_client_ai` AFTER INSERT ON `client` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('client', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:u', COALESCE(NEW.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_client_au`;
CREATE TRIGGER `mcl_client_au` AFTER UPDATE ON `client` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('client', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('client:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('client:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:u', COALESCE(NEW.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('client:u', COALESCE(OLD.`User_id`, 0)) <> CONCAT('client:u', COALESCE(NEW.`User_id`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client:u', COALESCE(OLD.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_client_services_ad`;
CREATE TRIGGER `mcl_client_services_ad` AFTER DELETE ON `client_services` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('client_services', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client_services:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_client_services_ai`;
CREATE TRIGGER `mcl_client_services_ai` AFTER INSERT ON `client_services` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('client_services', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client_services:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_client_services_au`;
CREATE TRIGGER `mcl_client_services_au` AFTER UPDATE ON `client_services` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('client_services', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client_services:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('client_services:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('client_services:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('client_services:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_consultation_ad`;
CREATE TRIGGER `mcl_consultation_ad` AFTER DELETE ON `consultation` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('consultation', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('consultation:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_consultation_ai`;
CREATE TRIGGER `mcl_consultation_ai` AFTER INSERT ON `consultation` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('consultation', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('consultation:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_consultation_au`;
CREATE TRIGGER `mcl_consultation_au` AFTER UPDATE ON `consultation` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('consultation', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('consultation:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('consultation:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('consultation:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('consultation:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_documents_ad`;
CREATE TRIGGER `mcl_documents_ad` AFTER DELETE ON `documents` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('documents', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('documents:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_documents_ai`;
CREATE TRIGGER `mcl_documents_ai` AFTER INSERT ON `documents` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('documents', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('documents:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_documents_au`;
CREATE TRIGGER `mcl_documents_au` AFTER UPDATE ON `documents` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('documents', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('documents:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('documents:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('documents:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('documents:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_notifications_ad`;
CREATE TRIGGER `mcl_notifications_ad` AFTER DELETE ON `notifications` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('notifications', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('notifications:u', COALESCE(OLD.`user_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_notifications_ai`;
CREATE TRIGGER `mcl_notifications_ai` AFTER INSERT ON `notifications` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('notifications', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('notifications:u', COALESCE(NEW.`user_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_notifications_au`;
CREATE TRIGGER `mcl_notifications_au` AFTER UPDATE ON `notifications` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('notifications', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('notifications:u', COALESCE(NEW.`user_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('notifications:u', COALESCE(OLD.`user_id`, 0)) <> CONCAT('notifications:u', COALESCE(NEW.`user_id`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('notifications:u', COALESCE(OLD.`user_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_payment_ad`;
CREATE TRIGGER `mcl_payment_ad` AFTER DELETE ON `payment` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('payment', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('payment:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_payment_ai`;
CREATE TRIGGER `mcl_payment_ai` AFTER INSERT ON `payment` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('payment', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('payment:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_payment_au`;
CREATE TRIGGER `mcl_payment_au` AFTER UPDATE ON `payment` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('payment', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('payment:c', COALESCE(NEW.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('payment:c', COALESCE(OLD.`Client_ID`, 0)) <> CONCAT('payment:c', COALESCE(NEW.`Client_ID`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('payment:c', COALESCE(OLD.`Client_ID`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_user_ad`;
CREATE TRIGGER `mcl_user_ad` AFTER DELETE ON `user` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('user', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user:u', COALESCE(OLD.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_user_ai`;
CREATE TRIGGER `mcl_user_ai` AFTER INSERT ON `user` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('user', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user:u', COALESCE(NEW.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_user_au`;
CREATE TRIGGER `mcl_user_au` AFTER UPDATE ON `user` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('user', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user:u', COALESCE(NEW.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('user:u', COALESCE(OLD.`User_id`, 0)) <> CONCAT('user:u', COALESCE(NEW.`User_id`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user:u', COALESCE(OLD.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

DROP TRIGGER IF EXISTS `mcl_user_specialization_ad`;
CREATE TRIGGER `mcl_user_specialization_ad` AFTER DELETE ON `user_specialization` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('user_specialization', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user_specialization:u', COALESCE(OLD.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_user_specialization_ai`;
CREATE TRIGGER `mcl_user_specialization_ai` AFTER INSERT ON `user_specialization` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('user_specialization', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user_specialization:u', COALESCE(NEW.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
END;

DROP TRIGGER IF EXISTS `mcl_user_specialization_au`;
CREATE TRIGGER `mcl_user_specialization_au` AFTER UPDATE ON `user_specialization` FOR EACH ROW BEGIN
INSERT INTO `monitoring_change_log` (change_key, version) VALUES ('user_specialization', 1) ON DUPLICATE KEY UPDATE version = version + 1;
INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user_specialization:u', COALESCE(NEW.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1;
IF CONCAT('user_specialization:u', COALESCE(OLD.`User_id`, 0)) <> CONCAT('user_specialization:u', COALESCE(NEW.`User_id`, 0)) THEN INSERT INTO `monitoring_change_log` (change_key, version) VALUES (CONCAT('user_specialization:u', COALESCE(OLD.`User_id`, 0)), 1) ON DUPLICATE KEY UPDATE version = version + 1; END IF;
END;

