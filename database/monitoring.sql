-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Jul 28, 2026 at 01:06 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `dbmonitoring`
--

-- --------------------------------------------------------

--
-- Table structure for table `announcements`
--

CREATE TABLE `announcements` (
  `announcement_ID` int(11) NOT NULL,
  `title` varchar(255) NOT NULL,
  `description` text NOT NULL,
  `start_date` date DEFAULT NULL,
  `end_date` date DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `appointment`
--

CREATE TABLE `appointment` (
  `Appointment_ID` int(11) NOT NULL,
  `Client_ID` int(11) NOT NULL,
  `Services_type_Id` int(11) NOT NULL,
  `Status_ID` int(11) NOT NULL,
  `action_by` int(11) DEFAULT NULL,
  `Date` date NOT NULL,
  `Reschedule_Date` date DEFAULT NULL,
  `Reschedule_Time` time DEFAULT NULL,
  `Description` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `appointment`
--

INSERT INTO `appointment` (`Appointment_ID`, `Client_ID`, `Services_type_Id`, `Status_ID`, `action_by`, `Date`, `Reschedule_Date`, `Reschedule_Time`, `Description`) VALUES
(1, 11, 3, 8, 1, '2026-07-07', NULL, NULL, '[Service] Auditing\n[Service_ID] 3\n[Appointment_Type] Online\n[Time] 05:11\n[CreatedAt] 2026-07-06T23:11:47+02:00\n[Reject_Reason] tyghghh'),
(2, 11, 3, 7, 1, '2026-07-26', '2026-07-26', '13:24:00', '[Service] Auditing\n[Service_ID] 3\n[Appointment_Type] Online\n[Notes] Auditing\n[CreatedAt] 2026-07-25T07:24:53+02:00\n[Time] 13:24\n[Reschedule_Date] 2026-07-26\n[Reschedule_Time] 13:24\n[Reschedule_Reason] ewewew'),
(3, 11, 3, 9, 1, '2026-07-29', '2026-07-29', '15:25:00', '[Service] Auditing\n[Service_ID] 3\n[Appointment_Type] Online\n[Notes] Auditing Purpose: Audited FS for SEC submission\n[CreatedAt] 2026-07-27T09:25:37+02:00\n[Attachment] uploads/appointment_files/appt_3_112f64346c7e9bdc_4a9249db-60f4-4590-9d14-a85b444bd7cf.jpg\n[Time] 15:25\n[Reschedule_Date] 2026-07-29\n[Reschedule_Time] 15:25\n[Reschedule_Reason] 43434');

-- --------------------------------------------------------

--
-- Table structure for table `audit_logs`
--

CREATE TABLE `audit_logs` (
  `audit_logs_ID` int(11) NOT NULL,
  `user_id` int(11) DEFAULT NULL,
  `action` varchar(255) DEFAULT NULL,
  `ip_address` varchar(45) DEFAULT NULL,
  `location` varchar(255) DEFAULT NULL,
  `device` varchar(100) DEFAULT NULL,
  `browser` varchar(100) DEFAULT NULL,
  `os` varchar(100) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `bundle_tasks`
--

CREATE TABLE `bundle_tasks` (
  `Bundle_Tasks_ID` int(11) NOT NULL,
  `Services_type_Id` int(11) NOT NULL,
  `Step_Number` int(11) NOT NULL,
  `Assignee` varchar(50) NOT NULL,
  `Step_Text` text NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `bundle_tasks`
--

INSERT INTO `bundle_tasks` (`Bundle_Tasks_ID`, `Services_type_Id`, `Step_Number`, `Assignee`, `Step_Text`) VALUES
(1, 1, 1, 'secretary', 'Communicate with the client via text or email to gather the required non-VAT filing information.'),
(2, 1, 2, 'accountant', 'Encode and organize the collected data into the Excel template for non-VAT processing.'),
(3, 1, 3, 'accountant', 'Review and validate the sales and purchases records for the non-VAT period.'),
(4, 1, 4, 'secretary', 'Submit the non-VAT filing and save the official proof of submission.'),
(5, 2, 1, 'accountant', 'Gather and review all sales and purchases records for the VAT period.'),
(6, 2, 2, 'accountant', 'Perform data entry of all VAT-related transactions into the accounting system.'),
(7, 2, 3, 'accountant', 'Record journal entries or encode the data into the BIR system for VAT computation.'),
(8, 2, 4, 'secretary', 'Process the tax filing and confirm payment of the VAT due.'),
(9, 3, 1, 'accountant', 'Add all sales for the audit period and compile the complete sales records.'),
(10, 3, 2, 'secretary', 'Prepare and submit the filing based on the audited sales data.'),
(11, 4, 1, 'secretary', 'Collect and organize all bookkeeping documents from the client.'),
(12, 4, 2, 'accountant', 'Record and process cash vouchers for all transactions.'),
(13, 4, 3, 'accountant', 'Prepare and reconcile bank statements on a monthly basis.'),
(16, 5, 1, 'secretary', 'Confirm the client\'s requirements and identify missing documents.'),
(17, 5, 2, 'secretary', 'Prepare the processing checklist and required forms.'),
(18, 5, 3, 'accountant', 'Review the submitted details and attachments for completeness.'),
(19, 5, 4, 'secretary', 'Submit the processed documents and track the status update.');

-- --------------------------------------------------------

--
-- Table structure for table `business`
--

CREATE TABLE `business` (
  `Business_id` int(11) NOT NULL,
  `Client_ID` int(11) NOT NULL,
  `Brand_name` varchar(150) NOT NULL,
  `Business_type_ID` int(11) NOT NULL,
  `Status_id` int(11) DEFAULT NULL,
  `Province` varchar(150) DEFAULT NULL,
  `Municipality` varchar(150) DEFAULT NULL,
  `Postal_code` varchar(20) DEFAULT NULL,
  `Barangay` varchar(150) DEFAULT NULL,
  `Street_address` varchar(255) DEFAULT NULL,
  `Email_address` varchar(150) DEFAULT NULL,
  `TIN_number` varchar(50) DEFAULT NULL,
  `Contact_number` varchar(20) DEFAULT NULL,
  `Date_added` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `business`
--

INSERT INTO `business` (`Business_id`, `Client_ID`, `Brand_name`, `Business_type_ID`, `Status_id`, `Province`, `Municipality`, `Postal_code`, `Barangay`, `Street_address`, `Email_address`, `TIN_number`, `Contact_number`, `Date_added`) VALUES
(11, 10, 'FDMR', 1, 17, 'Agusan Del Norte', 'Butuan City (Capital)', '8600', 'Agao Pob. (Bgy. 3)', 'Zone 1', 'nacaya.michael123@gmail.com', '12323', '09354786152', '2026-03-20 13:25:13'),
(12, 11, 'O.G Old Gamer', 2, 18, 'Misamis Oriental', 'Cagayan De Oro City (Capital)', '9000', 'Bonbon', 'zone 1', 'domingo.ancog42@gmail.com', '123', '09354786152', '2026-03-20 14:22:53'),
(13, 12, 'Northstar Retail Hub', 1, 18, 'Metro Manila', 'Quezon City', '1105', 'Batasan Hills', 'Lot 12, Phase 3', 'elaine.santos@example.com', '120000001201', '09170000001', '2026-03-21 08:15:00'),
(14, 13, 'Castro Logistics Services', 2, 18, 'Cebu', 'Cebu City', '6000', 'Lahug', 'Unit 4, Logistics Park', 'jose.castro@example.com', '120000001202', '09170000002', '2026-03-21 08:30:00'),
(15, 14, 'Reyes Food Corner', 1, 18, 'Davao del Sur', 'Davao City', '8000', 'Buhangin', 'Door 5, Market Lane', 'maria.reyes@example.com', '120000001203', '09170000003', '2026-03-21 08:45:00'),
(16, 15, 'PDC Digital Solutions', 3, 18, 'Iloilo', 'Iloilo City', '5000', 'Mandurriao', '3rd Floor, Tech Arcade', 'paolo.delacruz@example.com', '120000001204', '09170000004', '2026-03-21 09:00:00'),
(17, 16, 'Flores Wellness Studio', 1, 18, 'Cavite', 'Bacoor', '4102', 'Molino III', 'Blk 8 Lot 4', 'andrea.flores@example.com', '120000001205', '09170000005', '2026-03-22 09:15:00'),
(18, 17, 'Ramos Hardware Trading', 2, 18, 'Laguna', 'Calamba City', '4027', 'Palo Alto', 'Warehouse 2, National Road', 'miguel.ramos@example.com', '120000001206', '09170000006', '2026-03-22 09:30:00'),
(19, 18, 'Mendoza Creative Prints', 1, 18, 'Bulacan', 'Malolos City', '3000', 'Santo Rosario', 'Print Hub Building', 'sofia.mendoza@example.com', '120000001207', '09170000007', '2026-03-22 09:45:00'),
(20, 19, 'Garcia Agri Supply', 3, 18, 'Pangasinan', 'Urdaneta City', '2428', 'Nancalobasaan', 'Zone 2, Highway Frontage', 'daniel.garcia@example.com', '120000001208', '09170000008', '2026-03-23 10:00:00'),
(21, 20, 'Torres Home Essentials', 2, 18, 'Rizal', 'Antipolo City', '1870', 'San Isidro', 'Sitio Centro, Block 6', 'camille.torres@example.com', '120000001209', '09170000009', '2026-03-23 10:15:00'),
(22, 21, 'Navarro Auto Care', 1, 18, 'Pampanga', 'San Fernando City', '2000', 'Sindalan', 'MacArthur Highway', 'adrian.navarro@example.com', '120000001210', '09170000010', '2026-03-23 10:30:00');

-- --------------------------------------------------------

--
-- Table structure for table `business_type`
--

CREATE TABLE `business_type` (
  `Business_type_ID` int(11) NOT NULL,
  `Business_name` varchar(150) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `business_type`
--

INSERT INTO `business_type` (`Business_type_ID`, `Business_name`) VALUES
(3, 'Corporation'),
(2, 'Partnership'),
(1, 'Sole Proprietor');

-- --------------------------------------------------------

--
-- Table structure for table `certificates`
--

CREATE TABLE `certificates` (
  `certificates_ID` int(11) NOT NULL,
  `certificate_id` varchar(50) NOT NULL,
  `Client_ID` int(11) NOT NULL,
  `Client_services_ID` int(11) DEFAULT NULL,
  `Services_type_Id` int(11) DEFAULT NULL,
  `Edit_certificate_ID` int(11) DEFAULT NULL,
  `end_date` date DEFAULT NULL,
  `issue_date` date NOT NULL,
  `issued_by` varchar(150) DEFAULT NULL,
  `company_name` varchar(150) DEFAULT 'Guibone Accounting Services' COMMENT 'Snapshot at time of issuance. Source of truth: settings.system_company_name',
  `template_snapshot` longtext DEFAULT NULL,
  `certificate_html` longtext DEFAULT NULL,
  `recipient_email` varchar(150) DEFAULT NULL,
  `delivery_status` varchar(50) NOT NULL DEFAULT 'pending',
  `delivery_message` text DEFAULT NULL,
  `delivered_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `certificates`
--

INSERT INTO `certificates` (`certificates_ID`, `certificate_id`, `Client_ID`, `Client_services_ID`, `Services_type_Id`, `Edit_certificate_ID`, `end_date`, `issue_date`, `issued_by`, `company_name`, `template_snapshot`, `certificate_html`, `recipient_email`, `delivery_status`, `delivery_message`, `delivered_at`, `created_at`) VALUES
(4, 'CERT-20260727-AC4E46', 11, 14, 3, 7, '2026-07-27', '2026-07-27', 'admin', 'Guibone Accounting Services (GAS)', '{\"themeKey\":\"none\",\"pageSize\":\"A4\",\"fontFamily\":\"arial\",\"logoSrc\":\"\",\"logoBlock\":{\"x\":346,\"y\":72,\"size\":102},\"contentBlock\":{\"x\":100,\"y\":352,\"width\":540,\"text\":\"\",\"fontSize\":30,\"bold\":false,\"align\":\"center\",\"color\":\"#0f172a\"},\"textBlocks\":[{\"id\":\"default-title\",\"x\":120,\"y\":220,\"width\":554,\"text\":\"CERTIFICATE OF SERVICE COMPLETION\",\"fontSize\":24,\"bold\":true,\"align\":\"center\",\"color\":\"#000000\"},{\"id\":\"default-body\",\"x\":124,\"y\":304,\"width\":548,\"text\":\"This is to certify that\\n\\nFrancis G. Alaba\\n\\nhas successfully completed the Auditing\\nprovided by Guibone Accounting Services (GAS).\\n\\nThe service covered the period from Jul 27, 2026 to Jul 27, 2026,\\nand has been completed in accordance with professional accounting standards.\\n\\nThis certificate is issued as proof that the required service has been duly completed.\\n\\nIssued this Jul 27, 2026\\n\\nGuibone Accounting Services (GAS)\",\"fontSize\":18,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"},{\"id\":\"default-footer\",\"x\":124,\"y\":1011,\"width\":548,\"text\":\"Certificate ID: CERT-20260727-AC4E46\",\"fontSize\":14,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"}],\"signatureBlocks\":[{\"id\":\"default-authorized-signature\",\"x\":474,\"y\":938,\"width\":220,\"label\":\"admin\\nAuthorized Representative\",\"fontSize\":11,\"color\":\"#000000\",\"signatureSrc\":\"\"}]}', NULL, 'michaelnacaya86@gmail.com', 'sent', 'Certificate sent to michaelnacaya86@gmail.com.', '2026-07-27 11:57:56', '2026-07-27 09:57:43');

-- --------------------------------------------------------

--
-- Table structure for table `civil_status_type`
--

CREATE TABLE `civil_status_type` (
  `civil_status_type_ID` int(11) NOT NULL,
  `civil_status_type_name` varchar(50) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `civil_status_type`
--

INSERT INTO `civil_status_type` (`civil_status_type_ID`, `civil_status_type_name`) VALUES
(6, 'Annulled'),
(5, 'Divorced'),
(2, 'Married'),
(4, 'Separated'),
(1, 'Single'),
(3, 'Widowed');

-- --------------------------------------------------------

--
-- Table structure for table `client`
--

CREATE TABLE `client` (
  `Client_ID` int(11) NOT NULL,
  `User_id` int(11) DEFAULT NULL,
  `First_name` varchar(100) NOT NULL,
  `Middle_name` varchar(100) DEFAULT NULL,
  `Last_name` varchar(100) NOT NULL,
  `Email` varchar(150) DEFAULT NULL,
  `Profile_Image` varchar(255) DEFAULT NULL,
  `Phone` varchar(20) DEFAULT NULL,
  `Date_of_Birth` date DEFAULT NULL,
  `civil_status_type_ID` int(11) DEFAULT NULL,
  `Province` varchar(150) DEFAULT NULL,
  `Municipality` varchar(150) DEFAULT NULL,
  `Postal_code` varchar(20) DEFAULT NULL,
  `Barangay` varchar(150) DEFAULT NULL,
  `Street_address` varchar(255) DEFAULT NULL,
  `Tin_no` varchar(50) DEFAULT NULL,
  `Status_id` int(11) DEFAULT NULL,
  `action_by` int(11) DEFAULT NULL,
  `Rejection_reason` text DEFAULT NULL,
  `Registered_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `client`
--

INSERT INTO `client` (`Client_ID`, `User_id`, `First_name`, `Middle_name`, `Last_name`, `Email`, `Profile_Image`, `Phone`, `Date_of_Birth`, `civil_status_type_ID`, `Province`, `Municipality`, `Postal_code`, `Barangay`, `Street_address`, `Tin_no`, `Status_id`, `action_by`, `Rejection_reason`, `Registered_at`) VALUES
(10, 23, 'Michael', 'I.', 'Nacaya', 'nacaya.michael123@gmail.com', NULL, '09354786152', '2026-03-20', 1, 'Agusan Del Norte', 'Butuan City (Capital)', '8600', 'Agao Pob. (Bgy. 3)', 'Zone 1', '12342', 1, 1, NULL, '2026-03-20 13:25:12'),
(11, 24, 'Francis', 'G.', 'Alaba', 'michaelnacaya86@gmail.com', 'uploads/profile_images/client_11_profile_f6711703e38fb0a1_itachi-uchiha-itachi.gif', '09543432452', '2026-03-20', 1, 'Misamis Oriental', 'Cagayan De Oro City (Capital)', '9000', 'Bonbon', 'zone 1', '12334', 1, 1, NULL, '2026-03-20 14:22:53'),
(12, 25, 'Elaine', 'M.', 'Santos', 'elaine.santos@example.com', NULL, '09170000001', '1994-05-12', 1, 'Metro Manila', 'Quezon City', '1105', 'Batasan Hills', 'Lot 12, Phase 3', '120000001201', 1, 1, NULL, '2026-03-21 08:10:00'),
(13, 26, 'Jose', 'P.', 'Castro', 'jose.castro@example.com', NULL, '09170000002', '1990-09-21', 2, 'Cebu', 'Cebu City', '6000', 'Lahug', 'Unit 4, Logistics Park', '120000001202', 1, 1, NULL, '2026-03-21 08:25:00'),
(14, 27, 'Maria', 'L.', 'Reyes', 'maria.reyes@example.com', NULL, '09170000003', '1996-02-14', 1, 'Davao del Sur', 'Davao City', '8000', 'Buhangin', 'Door 5, Market Lane', '120000001203', 1, 1, NULL, '2026-03-21 08:40:00'),
(15, 28, 'Paolo', 'D.', 'Dela Cruz', 'paolo.delacruz@example.com', NULL, '09170000004', '1989-11-30', 2, 'Iloilo', 'Iloilo City', '5000', 'Mandurriao', '3rd Floor, Tech Arcade', '120000001204', 1, 1, NULL, '2026-03-21 08:55:00'),
(16, 29, 'Andrea', 'S.', 'Flores', 'andrea.flores@example.com', NULL, '09170000005', '1993-07-08', 1, 'Cavite', 'Bacoor', '4102', 'Molino III', 'Blk 8 Lot 4', '120000001205', 1, 1, NULL, '2026-03-22 09:10:00'),
(17, 30, 'Miguel', 'A.', 'Ramos', 'miguel.ramos@example.com', NULL, '09170000006', '1988-03-17', 2, 'Laguna', 'Calamba City', '4027', 'Palo Alto', 'Warehouse 2, National Road', '120000001206', 1, 1, NULL, '2026-03-22 09:25:00'),
(18, 31, 'Sofia', 'C.', 'Mendoza', 'sofia.mendoza@example.com', NULL, '09170000007', '1995-12-03', 1, 'Bulacan', 'Malolos City', '3000', 'Santo Rosario', 'Print Hub Building', '120000001207', 1, 1, NULL, '2026-03-22 09:40:00'),
(19, 32, 'Daniel', 'T.', 'Garcia', 'daniel.garcia@example.com', NULL, '09170000008', '1991-06-26', 2, 'Pangasinan', 'Urdaneta City', '2428', 'Nancalobasaan', 'Zone 2, Highway Frontage', '120000001208', 1, 1, NULL, '2026-03-23 09:55:00'),
(20, 33, 'Camille', 'R.', 'Torres', 'camille.torres@example.com', NULL, '09170000009', '1997-01-19', 1, 'Rizal', 'Antipolo City', '1870', 'San Isidro', 'Sitio Centro, Block 6', '120000001209', 1, 1, NULL, '2026-03-23 10:10:00'),
(21, 34, 'Adrian', 'V.', 'Navarro', 'adrian.navarro@example.com', NULL, '09170000010', '1987-10-11', 2, 'Pampanga', 'San Fernando City', '2000', 'Sindalan', 'MacArthur Highway', '120000001210', 1, 1, NULL, '2026-03-23 10:25:00');

-- --------------------------------------------------------

--
-- Table structure for table `client_reports`
--

CREATE TABLE `client_reports` (
  `Client_report_ID` int(11) NOT NULL,
  `Client_ID` int(11) NOT NULL,
  `report_type` varchar(20) NOT NULL COMMENT 'audit | tax',
  `tax_type` varchar(20) NOT NULL DEFAULT '' COMMENT 'vat | non_vat; empty for audit reports',
  `title` varchar(191) NOT NULL DEFAULT '',
  `notes` text DEFAULT NULL,
  `filename` varchar(255) NOT NULL,
  `filepath` varchar(255) NOT NULL,
  `file_size` int(11) NOT NULL DEFAULT 0,
  `uploaded_by` int(11) DEFAULT NULL COMMENT 'user.User_id of the admin or secretary who uploaded it',
  `email_status` varchar(20) NOT NULL DEFAULT 'pending' COMMENT 'pending | sent | failed | skipped',
  `email_message` varchar(255) NOT NULL DEFAULT '',
  `uploaded_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `client_services`
--

CREATE TABLE `client_services` (
  `Client_services_ID` int(11) NOT NULL,
  `Client_ID` int(11) DEFAULT NULL,
  `Services_type_Id` int(11) DEFAULT NULL,
  `Name` varchar(150) NOT NULL,
  `created_by` int(11) DEFAULT NULL,
  `User_ID` int(11) DEFAULT NULL,
  `Steps` text DEFAULT NULL COMMENT 'Runtime snapshot of task steps. Canonical source: bundle_tasks. Candidate for future junction table normalization.',
  `Date` date DEFAULT NULL,
  `Status_ID` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `client_services`
--

INSERT INTO `client_services` (`Client_services_ID`, `Client_ID`, `Services_type_Id`, `Name`, `created_by`, `User_ID`, `Steps`, `Date`, `Status_ID`) VALUES
(14, 11, 3, 'Auditing', 1, 36, '[Progress] 100\n[Priority] High\n[Appointment_ID] 2\nStep 1 (Accountant): Add all sales for the audit period and compile the complete sales records.\nStep 2 (Secretary): Prepare and submit the filing based on the audited sales data.\n[Deadline] 2026-08-03\n[CreatedAt] 2026-07-27T11:46:10+02:00\n[StepDone] 1,2\n[StepCompletedAt 1] 2026-07-27T17:54:00+08:00\n[StepCompletedAt 2] 2026-07-27T17:54:03+08:00\n[Done]', '2026-08-03', 12);

-- --------------------------------------------------------

--
-- Table structure for table `consultation`
--

CREATE TABLE `consultation` (
  `Consultation_ID` int(11) NOT NULL,
  `Description` text DEFAULT NULL,
  `Status_ID` int(11) DEFAULT NULL,
  `Services_type_Id` int(11) DEFAULT NULL,
  `Client_ID` int(11) NOT NULL,
  `action_by` int(11) DEFAULT NULL,
  `Date` date DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `documents`
--

CREATE TABLE `documents` (
  `Documents_ID` int(11) NOT NULL,
  `appointment_id` int(11) DEFAULT NULL,
  `Client_ID` int(11) DEFAULT NULL,
  `Document_type_ID` int(11) DEFAULT NULL,
  `Status_id` int(11) DEFAULT NULL,
  `filename` varchar(255) DEFAULT NULL,
  `filepath` varchar(255) DEFAULT NULL,
  `duration_days` int(11) DEFAULT NULL,
  `expiration_date` date DEFAULT NULL,
  `uploaded_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `documents`
--

INSERT INTO `documents` (`Documents_ID`, `appointment_id`, `Client_ID`, `Document_type_ID`, `Status_id`, `filename`, `filepath`, `duration_days`, `expiration_date`, `uploaded_at`) VALUES
(12, NULL, 10, 1, NULL, 'PSA Birth Certificate.png', 'uploads/client_files/client_10_doc_1_759e16efe2673fb7_PSA_Birth_Certificate.png', NULL, NULL, '2026-03-20 13:25:13'),
(13, NULL, 10, 2, NULL, 'PSA Birth Certificate.png', 'uploads/client_files/client_10_doc_2_c2b3a9b936fbb0ff_PSA_Birth_Certificate.png', NULL, NULL, '2026-03-20 13:25:13'),
(14, NULL, 11, 1, NULL, 'ezgif-frame-022.png', 'uploads/client_files/client_11_doc_1_a7bf995b2a09968f_ezgif-frame-022.png', NULL, NULL, '2026-03-20 14:22:53'),
(15, NULL, 11, 2, NULL, 'ezgif-frame-022.png', 'uploads/client_files/client_11_doc_2_0595ab585a6bb0a1_ezgif-frame-022.png', NULL, NULL, '2026-03-20 14:22:53'),
(16, NULL, 11, 4, NULL, 'ezgif-frame-023.png', 'uploads/client_files/client_11_doc_4_c8ad7a842d622883_ezgif-frame-023.png', NULL, NULL, '2026-03-20 14:22:53'),
(17, 3, NULL, NULL, NULL, '4a9249db-60f4-4590-9d14-a85b444bd7cf.jpg', 'uploads/appointment_files/appt_3_112f64346c7e9bdc_4a9249db-60f4-4590-9d14-a85b444bd7cf.jpg', NULL, NULL, '2026-07-27 07:25:37');

-- --------------------------------------------------------

--
-- Table structure for table `document_type`
--

CREATE TABLE `document_type` (
  `Document_type_ID` int(11) NOT NULL,
  `Document_name` varchar(150) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `document_type`
--

INSERT INTO `document_type` (`Document_type_ID`, `Document_name`) VALUES
(7, 'bir'),
(2, 'birth_certificate'),
(4, 'business_permit'),
(5, 'dti'),
(3, 'marriage_contract'),
(10, 'pag_ibig'),
(9, 'philhealth'),
(6, 'sec'),
(8, 'sss'),
(1, 'valid_id');

-- --------------------------------------------------------

--
-- Table structure for table `edit_certificate`
--

CREATE TABLE `edit_certificate` (
  `Edit_certificate_ID` int(11) NOT NULL,
  `template_id` varchar(80) NOT NULL,
  `Services_type_Id` int(11) DEFAULT NULL,
  `service_key` varchar(50) DEFAULT NULL,
  `template_name` varchar(150) DEFAULT NULL,
  `page_size` varchar(20) NOT NULL DEFAULT 'A4',
  `font_family` varchar(50) NOT NULL DEFAULT 'arial',
  `theme_key` varchar(50) NOT NULL DEFAULT 'none',
  `logo_src` longtext DEFAULT NULL,
  `logo_block` longtext DEFAULT NULL,
  `content_block` longtext DEFAULT NULL,
  `text_blocks` longtext DEFAULT NULL,
  `signature_blocks` longtext DEFAULT NULL,
  `is_selected` tinyint(1) NOT NULL DEFAULT 0,
  `User_id` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `edit_certificate`
--

INSERT INTO `edit_certificate` (`Edit_certificate_ID`, `template_id`, `Services_type_Id`, `service_key`, `template_name`, `page_size`, `font_family`, `theme_key`, `logo_src`, `logo_block`, `content_block`, `text_blocks`, `signature_blocks`, `is_selected`, `User_id`, `created_at`, `updated_at`) VALUES
(4, 'certificate-1785146180-562880e9', 1, 'tax_filing_non_vat', 'Tax Filing - Non-VAT Certificate', 'A4', 'arial', 'none', 'data:image/jpeg;base64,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', '{\"x\":346,\"y\":72,\"size\":102}', '{\"x\":100,\"y\":352,\"width\":540,\"text\":\"\",\"fontSize\":30,\"bold\":false,\"align\":\"center\",\"color\":\"#0f172a\"}', '[{\"id\":\"default-title\",\"x\":120,\"y\":220,\"width\":554,\"text\":\"CERTIFICATE OF SERVICE COMPLETION\",\"fontSize\":24,\"bold\":true,\"align\":\"center\",\"color\":\"#000000\"},{\"id\":\"default-body\",\"x\":124,\"y\":304,\"width\":548,\"text\":\"This is to certify that\\n\\n[CLIENT NAME]\\n\\nhas successfully completed the [SERVICE TYPE]\\nprovided by [COMPANY NAME].\\n\\nThe service covered the period from [START DATE] to [END DATE],\\nand has been completed in accordance with professional accounting standards.\\n\\nThis certificate is issued as proof that the required service has been duly completed.\\n\\nIssued this [DATE]\\n\\n[COMPANY NAME]\",\"fontSize\":18,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"},{\"id\":\"default-footer\",\"x\":124,\"y\":1011,\"width\":548,\"text\":\"Certificate ID: [CERTIFICATE ID]\",\"fontSize\":14,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"}]', '[{\"id\":\"default-authorized-signature\",\"x\":474,\"y\":938,\"width\":220,\"label\":\"[AUTHORIZED SIGNATORY NAME]\\nAuthorized Representative\",\"fontSize\":11,\"color\":\"#000000\",\"signatureSrc\":\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAagAAADLCAYAAAA7pQeAAAAQAElEQVR4AezdB5wtS1Uu8H3f872fIAIXFESSJJGckaAgyUCWoHABAQEJooBcgiCgIEHCRZCMkiVLBskIKJIkSJAgCl4kS06Gp+/7D1OHfebMzJmZM2GHb35rTVVX9+6u/rq7Vq1Vq1b9r0n/ikAR2E0ELpKTXWWVr5r06mFlv5v0IeFHhP9ole+d9KXhd4TfGX5vWPqupO8Jvz38mvAXwv+zTf5Ojv92+Jvhb4Vt41GmHH8p+/41/PXw18JfDX8q/Lmw7S8n/afwv4XV5clJXxd+ZfjPws8Ou4e/SPrUsPzgP8/2C8KOfXnSV4Rftcp/mVQ5VvbqbDvvG5K+KSw9Mel9wg8IP3CVH5QUfietpvJwte3Yy6b8OuFfDMP+GklPEy7NIQIVUHP40FrlXUFAo3XRnGnwuZO/UPja4buGNY53S3rn8LPCLwu/dpU11K9PXuM+LTg07O9LuX1Yg6sBVqZhvUf2/U747qv8h0ld79JJLxVWF+klk79Y+KfDPx/+0fB26Qfzg1OEfyh8yrBtPMqU49Nn34+Hfzh86jBczpb0jGHbxyc9R/h0YXW5ddIheH89+RuH3cP1kt4iLD/4hGzfIExQXDMpYfFLSfEQIPbZ/oWUO++Vk/5cWPqwpPcP/174XqtM0MPvLtmWYrjaduzbUv6S8BCAhCKhO/2cCMA35pi/Dj8z/Jvh3w/fPvyz4cuESzOAQAXUDDyEVmFTBDSYesUacQ22ho7wOHEymdwxv7xNmBDRUL04eb36FyXVSOntvzV5msAnkn4mLE8r0GjRWAZ/PPv+Pqz3//CkGseHJn1k+Cbha4WvtsoaalqSxj1Fh0jDfmjjKJl3Z/+b12FCkDD7g+ybVb5n6gbvtfX745Svd097UfYvudZOiQC8Un58+fBNw48J3y/8uPBbwn8bnhZoH8o2Dc/75L5vnu2fCl8gXNpDBCqg9hDcnnoFAT1zPWQ9Zo26xpeZ677Z++Awk5YGTK+WcJhuGOQJEr1iZjAmL6YiwgP/SX7/pDAhwtRz3eT16n85KTOP3v7PJE8TOGfSM4XlaQXJHpWY2tRtLROAaxvnW+ZsGr1ppgkdl/L1mKakoVzLNAmmPz36WWVYw39t/Wgxa+9nr7bPvgGuA2udmuln4Z0Yz0z9mRDHc6UJ53Qb0vmzx3PxPvnt07L9D+EPhr2j30iqc0PT1kkixLzvZ005rTxJaScIVEDtBLXl/c0ZcuvMH1dIqsGnuTC/sP3TVDToepo+2sHGNowxMLkwezHRMHNpLPTENdTOpyFjGsqpt0UaitHQjFQj4fzYNTQY8oTXdKM1nT9trjoat5FeOmXqtZavn/K1jbNG669SPs1/l+3SwSCgMzP9LGjU45l5J5gTx3NlQh3PnJbuvaAte1eZYb2749364jq3c6qUEUQ0bZ0kQsxvaHkEl2+BZsbk61swpna7/IZAJ8h04rJZWotABdRaRJZr2ziHcY9z5baNFRAc7Pjs9j4kGo3BcoPpBtc/n+OYP3ysTGY0Fx+b39BUaAx6mjnsqMQJwHmwhoR5iBAZfKecQUMxmKPBaESmU73b0dCM1HjIaIw0FqO3bxDftdZjpr9csrTkCNDovR86U5wvdL6Mk413SyfN+0cL926yChgD894+KtjR9pMcQca2CEXWBJ26x+cIjh0EmU4cJxTOLH+TcmU6PMbdjIeeJWVLSRVQ8/nY2b4NIvtoaB9s6TQb4zMG9o3R3CG3RoDoORI0f5ptg8I+Bl5ZenWEhDGYf8w+3lZMbz7IMZhNozFYbjDd4HoOW5f0VgkazOzmY8UG0H3EmHnNhz34EjmT+mP79SaHUJE+Ovs1FIP1RFNUKgIzgQDTs3eTs4WxSu8si4JvcbzjzMnebd+j74HA0/H76Dp3wAmFM8vlso9WZZyL56Lx0JNT5nv13fpOn5Bt1yLsfEfZXEyqgDr453rhVIFgMSajx6R39daUMZcZMPdiTjNNhu2bDd24DaFA8NBsjM/4WGgMj805vMTGYgiaW2Xbx8OcwCsrm0cQ4cUU4ZxYj9CHhafHWNjWx0coZe8naPBv56w+Vvzc5H3EmCaWzVIRWBoEjE1593X8fA9Mhjp/HCx8N5gVg2nQN0aA+a5pUuuB5Ltl6bhtdup8EnacbbQPBKb2gGbGEuIbzWHzTRVQ+/f8vFyEBc2AICFUvFjvTxVse0H1mJjMhrmMHTy7D6PNNJnpA41/EDJYL4/QYnv38up56dlhQoXQ8rHwmLtiTqIME3A+LMzk4GPDn84xpSJQBI4dAVMQzCXzjRFgzIDGtHyP58vpCSRtg86ib3m9MbAcNvHt+maNbRGIxr+0LywPz88BrBmEYbLzQxVQu/us2KeNiWj4Ne7GVXif0Uyo58xtv5VL0phoM8keQTQhL6L5GV7MwTQsvS/nXssGdr3Q02w8yAuL2ck5ChiP0fPiyEDQYNcyxnRERVpQBHaGQH+1Swh8JOcxAZrw0p74lrUx5q1pAwgj478sLR/IsesR540bZgchyKRPcNG0DAXM/NhWBVSe3DEQ05lGn4ZCnedEYM6EbYLAQD9PMBrKuMxXkiEgeAeZe0Ho0FpGr4kN2ov4aznOizmYZkWlJ1TWsoHdHF4qAkVgCRD4bO5RG/DEpNoQjkmGCn4i2zqjhgnM2VrPfZ7pT/tiKGCMbXHMIOzsyylmhyqgtvYs9Fq8ANRkKjnVGXM+oJnozRAw42w0Ei8Qs5pZ6hfPjqHdGAxlYuOMoPdD6Bj32cjunJ+WikARKAJHRUAkE51jQwW/kaO5z3NwulnyOrisOckeQTrFxq5oVzQxwosQO+LA/S44CAG13/e40+vRYHjfvDAnoBkZK6Imc3dO0WFkDhBNyhwIvRgaE6FFeJmdzlPusB90owgUgSKwDwhwqjKB2BABT18dZW2YCfPM+6KrTFfjgtlg/mMG1AnXgbZtvmJ27S9VQH0fb541zHLmP5iT8PTsogGZlJnsChFS9hsX4sjgYWOu3hwQaFR6MSsH918RKAJFYAYR4DghWgkt6cypnzFsGpYxqmweRqw9NCrDCAQWgUZ4GXrQBh528G5vLLuAMklVT8JgpIgEBiLZcJnhYG08yTwEY0lCqzieZ52Hw27rmPIyIdB7LQKLhwDhQ8Myp0qHm4Yl6srzcquGK5IcIvMZCTZjXyxHIu2Lf2nepYDLhw7cjcyyCShBPrlrWgbAEgNMb1w7z7sKJm877tScHzykoe5yDWefXT2sSREoAkVgYRGgYYm6cqPcoeEKY1QsSjyRU3QYGecizMy7FHCZsNPGmmx82IE72Vh0AWXOkCCRbLDUU8skmEhqGQCumjDzMAQtBai5BCakmpek3P5yESgCRWARENjpPZj6YikVIdFElhHZn+VJMIG15zRWpY0VrsnkYcMiLE60s7XHHnV7EQWU+T8AIskNEIo8bab2NBgcHwgi9leakggOhNf0Mc0XgSJQBIrA4Qgw6YnVaQzLFBomQUvesDLxcJ4+Woef9zNz4Ih4QTMj6KaP2zA/7wLqB3JnJryKjgAgIYBIdSomSZ7dKySqAscG40fiXZm4xpRnwG/lgP4rAkWgCBSBHSEgzqdxepEqCCxh1ThWrBdzkCYm9idBddSLzaOA+r+5K379BubEdxMySGgPERoEUc3uyT/nn0XILGgHMFoVNZMHnmWvs7u0FoFuF4EiUAR2AYGn5BwivPOMFgmeMrB2/Iqg4g1oak4OX5/mRUCJScUN0sxoWs8zcjsG5qZXNBXuw6RYmpO1iggsA3c5tFQEikARKAIHgICxKMMpxq1MIOYZParBG5ByQXkYZYelsyygeNYZG+L+/eHUWvgOAgl/N9vGjMw94otPqxLuw6RYts7sLhWBIrA8CPROZxyB0YazalkyZFSXMsEkKPLFKDuUzpqA+pHUTIw6Zjtzk0hcamKKJ1zAqY4mjp02BbzuRG8wH+k/s10qAkWgCBSB2UZACLhfSRU5siVZIUFrxRU053TMQV3ZMSsCirbEbCeUPO8Qjg8qaJKYOUuif/O3J2kFWv13O8tFoAgUgSIwlwhY2JSgml66x+rBlhc5dEMHLaAsTUELemVqxPEhyeS/8+/FYduWVb5p8vb/R9KdUn9XBIpAESgCs4UAU58I6oJlj5rRpIxNrWwflIASLsPkWQNmAqryixfNW0RdnnjXS+3s/6+kpSJQBIpAEVhcBART4OQ27lDA7ZX8QQgonnU88cbkWSHgeXmYoSyek7Gnlcr1XxEoApPJpCAUgcVG4Mu5PXOpkqwQr+2VzH4KKK6E5icRQi7O/fA6yQgBz0+eBpXNUhEoAkWgCCwxAofW1tsPAcVDg7lOuAuqG7OeqA4mcL1siR9Cb70IFIEisOgIbPX+Dgml/EC0nySTyV4LKINdz8+VhjmPiyH3cNpUiktFoAgUgSJQBCY8tgcM/2dk9kpAcYIghISyuOzqxWhNVpmdditc3dWkCBSBIlAElhgBznHj9g+NR+2FgDJnicbEpOeCArUaZyKwbJeLwCEEmikCRWDpETD0c/NVFARjYGlb2dxtAWVO0xNy5oeFkVBEJybDUy9JqQgUgSJQBIrAYQhQZggp/gnW5ju0c7cElDhKhBApaI0l64Ucl6sQWIekYbZLRaAIFIEFQaC3sQsIWPpoRDS/W85nKY4k36NjFVDi4hlnMvvX4lXmMpnTdKPvnb7/i0ARKAJFoAhsiIDwRmKrfiJHiMGa5Pu0UwH10zmFk70qKU+9JBNOEOdJpnOaAkKpCBSBIlAENkXAkkhkySdzFN+FbyQ9jHYioESctYz6COj68pxR0D9OEIepZylfZuq9F4EiUASKwPoI8PT+ndVdYq+uG0FouwLK0hZUsh9fPTG38WsnL+hfklIRKAJFoAgUgaMiwJGOYwTtyRJL6/5gOwLqf3KGy4XR2/OP1lQHiABRKgILh0BvqAjsHQIcI0xFcoWT8k8sviRH0lYEFNvgyVM/FUPPUhjVmqZAabYIFIEiUAS2hAD54UAKjnWh5NflrQioh+SX4uklmTwy/8TQ61hTgCgVgSJQBIrAthCgPV1r9RcPXU03TDYTUJbeFX18hKDgpbc6qLXh+bqjCBSBIlAEisB6CJiWJDarfeQJa5z8hryRgLpEfsEv3SBWsivES28l039FoAgUgSJQBLaJAMcIPxH+bkvyZK2AMqeJSe/dOYvJU0kmX8k/3npJSkVg/hHoHRSBIrDvCDwvV2SNE85oy4EcpgWUaBCiQtwjJxrkZL+WDYNZSUpFoAgUgSJQBLaFAN8FXt9+dKv827IPAwFFU/pofiSeXpJDJI6etZvE1TtU2EwRKAJFoAgcFAJzd12RIm69Wmse4WK2rm4ePSGg7pDDfjI8iNsfk55I5F27aaDStAgUgSJQBLaDgHGm5+YHVst9bdK3hLdFBNTZp37x78n/drgmvYBQKgJFoAgUgR0jYHULjnbkyS/kLEfE2kvZpkRATZv2iVBoWAAAEABJREFU/nbTo7tz1hFo/YpAESgCB40AZzuOdoSTUEYscjuqEwH1xalfPmcq32wRKAJFoAgUge0gYP7s3fMDU5WSTCy/JN0RE1DfmvrljafyzRaBIlAE9g+BXmneETh/buAJYRNyk0xMxmXek98RE1BvmPol1cz2qafKmi0CRaAIFIEisBkCZMczcoBQRkkmt80/ThJJdk4E1OPX/PzK2ean/oikpSJQBIpAESgCmyFAED01BwyznjGnJ2X7mImAEnaCKjZ9sh/Nhrh73MwvnvwMUKtQBIpAESgCM4bAw1Of24Q5RDwu6XHhYzLr5feHiICyQQKa/yQ/zWfOBgH20qRDOiZbKgJFoAgUgSVG4Ady7yIN3TmpBWxpTA9OfldpCCgnNf+JQHqdjTVs1Vxug+IpnW3Nvm4WgSJwFAS6uwgsEAJXyb2YM8sp4n8nf7ewMScWt2R3j6YFlLN+Jv9+Pnyn8HfDa0k8pU+l8OnhHwuXikARKAJFYHkQoMi8PrdLdvxn0hPCzHxJdp9cZL2zPjqFZwpT26bd0FO0QgLIfja5E8NnDZeKQBEoAkVgIRFYuSkKiTGmk1a2JhOOdNr+PZ07u5GAUoev5h+17aJJnxZej6zv8eHsELePY0WypSJQBIpAEVggBLiQ/3Xu5/ZhJj3DQJznPp/tPaXNBNS4MElpNrCotJbjGOUjFQjQ4NgXUvDCsJtIUioCRaAIFIE5RoAwulfq/6rwucLfCVuOaUdx9fLbbdNWBNQ46TuTMUfqMknfFl6Prp9CauD/JP29cGnxEegdFoEisHgIWFzwI7mtB4ZPEf5S+JfDDw1r35PsPW1HQI3aWM/j8tm4VPgvwt8Mr0cPSKEbeXLSC4dLRaAIFIEiMNsIHJ/q/XH4/eFzh5GlMi6dzGvC+0o7EVCjgtzOb5CNi4TvE/6H8HpksSo3+5LsvF64VASKQBGYDQRai2kELpmNvwnz4mbe40p+s2wz6f1z0n2nYxFQo7L/lMwfhvnEM/FRAY1bpegwuk62aFyW9DCv6oezXSoCRaAIFIGDReAsubzQdiJAnC/5/w4/M2wC7rOSHhjthoCarvyLsmEQ7TxJ2TDvnfTj4WkyhiUyBUl9u+zgvpikVASKQBEoAvuMwE1yPW2x0HY/lLyxpl9NairRl5MeKO22gJq+Ge7nD0qB5eTNPP7z5P81POhCyQhUaz7VG5MXYDDJLFHrUgSKQBFYSAT4BXwgd0ZDEh2IOU+4O5Yw3tjZdfC0lwJq+u4IoJumgCpJWD0k+WmbJuH0lymjgcknWyoCRaAIFIE9QEDsVX4BF1w9Nzdygum3sz29gG02D5b2S0BN3yVh9bspOGf4qmFujP+W1KAcN0b7aVW0LzOVs6tUBIrAdhHo8UVgDQJXz/bXw2MKkLaWJnWNlPElSDJbdBACahoBiyMC60dSaBVGMZ6SnRiXIsT+JRs0q59JWioCRaAIFIHtI/Cz+cnHwq8Mc077r6S/Geadx8yX7GzSQQuoaVQIp6ulgHB6cdJBv5jMW8MfDBNiSUpFoAgUgSJwFATOm/3mML0lKce1JBPzUs1jFVCBoFI2g/y9Ks2SgPpejSYT8Z3MlzJwN8x/9vEKZCsFMMmvrFwEikARKAJHIiDqz3NTrNOfZGKeqvxvZMMaf0lmn2ZRQA3UTk6G+e8cSe8eHoN3Jv6+OttmNd84aakIFIEiUAS+h4B5TNpHwycCfYuf96jsIpxYqZKdH5plATVQ/EYyoqafISkPvyH9rVv17JSZFHyjpKXlQaB3WgSKwJEICFFkes+wMJl4e8Ucdufw9BSfbM4HzYOAmkYS4MJxiEQxBJUou9YkEU39rtMHN18EikARWHAETK41qda0HSGK3C6vaEEQdOjfpWBeed4E1MD55ckQVJYAETopmxPrUVnZ8WvZeEr4zOFSESgCRWC2ENi92lwrp2LKe3rSnwgjeZ32J9qYd55XATVwtwTI5bIhfNJjkqJT55/1qz6d1CAh898pky8VgSJQBBYBAdF5npobeVlYJz3JRPi4sydzi7BOepL5p3kXUOMJWALkt7IhsroJvmPSmZhSzH/fyj5RKsSdqrAKGKUiUATmEgFBXa1uSxC5AWPwN0zmumHzRpMsDi2KgBpP5O+TEaDWcsS3Sf7t4UGiVIg7RVgRYH+WHTcPnz48Q9SqFIGlQIDlg2cZZyfmehPz/yh3/siw1RGEQzPOzEqiA+pbtv227GfWH6k5PsamRUVg7uKpxsPXeQSuvluO5wUsPSF54X20Dzibc0M64J9LbQV1NZyhHVOmUz4zsfNSv12lRRNQAxwq7p9m47LhM4bNmrYelTAf2ZxwXf/1ZJ4WFr3XA+ZgIU6gQccUl4pAETgKAsLkWNTOHEUdQN/QifkNYUA4GCt+RbYJDIuXDhbKTARtk0jtM5DP8kGQ8DjTyfR7QsTCqBbLY8qy7Ztm0h+pKAk81TgEmPvjGyb0nIeQs/wPwScVsFrkBIIOqw/ngq+kjl8Nq5O2gLlM26BD657ukn2WElKP0ya/X0QQaafg9ehcVFtmgViTbHk1G9b4dsoXlhZVQE0/MN59HqgPiGAyCdhHQ4iN47x8HCz0vkSssG6Vj4W7phdhHNe0CCwKAqfLjVwsrNGX0i54fmmMBQ01tcN3oGP3ghxHS/HNsD58JtsadwFHLafjm2FCf3jK/Y4wIByumW1x3giMZA+RaDGHNtZkdBjfnLLdYKawozXgnAsIndPkmoSgtoCXMOuKIQHtwknZR3DR5Agz906g0djM1YSZtZNy2K6ROZ4EJkvPwEs7RjjrcB/tvnatIgd5omUQUNP4Wt9EGCXeL15Kk9pukAN8XElWSIBaQkyvy4Q3kS1oXkLRe3m9yCsH9l8RmAEEfip1oEXQIO6V/D3DtBg9f4vO0QZEYHlfys0pxNyQ8XtSRpOQ0i4sf6MxNrHTOXwHFhrVuaOlcEDSyTtTfrcZacinBYyG9Q/yA+xc6jqYFnZc9g2mNfxctneD4cIiMs4tPVXO7V7G9aU0L0JGw/+A7IfXqD8h992UrSXtgN85HmbmGREar8uB3L6ZMB2TzW0RAeTa5niO8ETPzxnUU/0+lPzS0LIJqLUP9iMp0EskeLy8Zl4bbHxSys3ATrJCAizeMTm9KD0nWpkgtvdJ2RXCpSKw2whoXI3N0Go07MYeaPg8t96di+nFYyFsjMMYgxEa7MHZR4vR87fEDW1ADEtjFRpnTHvKYeuSRlbsS40kdl6dNXUYTLvQYA7mPeb7GayRnRYwGlZLPGAaGW1sMJPbuhXZo0JjN/Aa15e+KdcyyZVr9n2Tp/WN+nsOp0iZezN+5Z7dDywIf2Nj2b1CjrNCA1dv2g/zIW87QnnlgE3+0WBFzzG+NtoUgl7cPM5e6rnJzxdz1/4KqNnHkMmC+e+2qSpvP+o/M8X9s+1DTbJCenmC2Cr3EWsoMCcNLzohp2e7cnD/FYEpBAgIJi8Nnw4OptV7v7x/3iOmNI2osRlajUaT95bxFdr/JabOt15Wo++9xM/IARpTzBGBY4JGdjCzlsZ3MI1DAzkaaNc0JkS4DHZODebghfMeC2brEe3FPdMIYeE7NxZGs4QXLYxwH789Phnediw0niuBJpaojkN2rRBNyzgcDdZ6eQo/lX8EFkHPGSSby0kVUJs/dy+KEPX3y2E+VB+xpT/0Ztnl2eKz6xBdKDmzuTU4erYaHS8l0wu7vsZgJ2p/TluacQQ8V71nWg8zG2FgoJ2JSKOlgcJMbBokAkgHB2voCAzmLrepwZNOM62JwKFB+Q2Bw5Tkd5g3qvcTO48GE9N2NKbYuBAtTCM7mJfc9HWa3z4Cnqlno3NKuHsGxvU8I6bVcUbarFiiTK/eBeN5NC0dFscYyyPQdIxNj1G21FwBtf3H74Xiwvor+aloFdR6vVJeSFTyFB8iDYeXkumFXZ85gIlQD5lZQSOlB80cw9ZP+GnkeEUdOkkzB4aADgUTi0bec9JRYRL27DRIGhHjkxobYxDGH2g9zGzeB7/ze891o5vwLjiX3/qdRo3J2bujkdPYYd5sBI73RD0IHA3dEDTGVze6Rsv3HwGCyTPyDAkcHVfWmenxLON5o2a88zxP2igtdpQvdVoBdeyP3wunV8oMQiXXmFiAUeNkAJUGZiB6+kp6yBobZh69YQPabPN62hoqPanhLaTxY8tWzmkDMzHwMuTOyxTANu5DwNPXWeY8E6uxEeOKcJGy5dN+4U3gcINmfjEI/cmAZdwR3oN1KGhANCHPSYPDccCz01MWpcT4ZH46WduoOJfnSZgxzxE8Q+NRH+8J5qzjfHrRNG3XUCeCRyPn3OX5RoAl5nm5BRrTDyb1fiWZEEpSzPRrrI/VxVCBjpBv3FCCIQXHLB1XQO3NI+chxU5v7MAYFrOPxoggseyyciZCPWfjBevVQsM1yvXAaFbc3vHts8PLzJ2X7do5eGJhLz+BpkdNW9NIcu5gatTQmtuhkWYvdx5hodTPuIbUXA9aYS6x7+T6tBZ1oHkQwNav4aCivjzLNN5iLTKjEuo+ZI05TeQTqbE5I0wuTKyEzntTBhep0FeEBY2VwPFsDGCbiU+YaTxy+IakQaH1em56u4QObcZ5aDzYeTxrY5iEGE8v9SZ4/EZdK3g2hHjhdngPvCO+UWZ+N8iVnqOFzg1rCWsMbXy8F94hHSHfOGcsTlm0Ly7tvn/n2B7P6dEVUPv74AyyeuFoVl5KPWfjBRo0rBc+XGA1yhpAbGY9zUnDOJhpaaPaE2gGaI2LGMRlMmJqpNWZ26GR5hpLE9PYM0sZ45AyU/LkIuim2Sx21ybwaBWOM4DL68g4ho9L6jxC/ss7H8HgWMc5nlDxgU6fe+QdT2txvGsQwDyruPirL+80AoVQNW7D3IVhRis9ZwAxZ0RvNNkNyf25D/eD4QBnTHgTNIMJTM8Ga1Bcy3OjDRE6BB0tmeDBTDQbXrg7lgYB78pjc7e8Br0nQwti6hdLzzuX3RPfis4qSwjNmqbvneZMQQt3DOZZqN3QDuh4CkTgN/YtLFdAzdaj1XDqoWvovNxebMwcxVVYwziY8NFoTjMT42hY9dw1tnfILXqxp+d2uMZmAi4/OYLMYqcRGE+h3dByCD/XND7CjVlKEzO/TJ5G5INzrOMc7+MzoH/EBY5SQEMiTKaZOYQQI1gGm3k/MJCq1zRG8joC7mVgqTcLZ2x8Ef6DCdqjVK27i8BhCNCKdMZ8e2OHqSvGrEW4IGBG+dqUJ6cOD8sB7Utkcr9hBRnH+vZvlQ3WE507wkrHLUWLRRVQi/U8aR6jYTX2obH1YTAp6oGNBpkW4CXXWB83mUykxsM06NPMJDEa/pEyjzn3tKA4Wt7xtJ9xjunUuIvxl+nrEoLqNM1MnqP+I+VZ6fcEy2DzTgYGUvb8xXrKvZtZReBsqZiQRIQTc342Jzw2fVumrqz1+rX/aGzcitbFDO178G3wEGW2Hr8lrGDABRgAABAASURBVJi+CSvaGCuJTtjYP7dpBdTcPrpdrziTmgZ9mpnWRsM/UuNCtLMhJLaSOt6A7zjHdMpzjQPI9HV5Su76DfaERWCPEGARIBg4QwjgytzMhEyYcHLwbe3WpX0bpguwVBirIvhMPRjnFxnHOLPxUo4ZHIPGvrlLK6Dm7pG1wkWgCEwjcIB5453MeMZUCQZVsfwFcxsTMmGibK/YeCcLCbO5MS8TgDkNjesZ5+YYZByMOdD2QTlAjTptK62A2hZcPbgIFIEisIKAeU0EkLHilYL8M1Zssj5HoGzuK9GYCCGCkinQeC/HIrFEjWVxqKBRGefm3Urjc8y+VnK7F6uA2i5iPb4IFIFlRsBYrnEhUSN4jcKCRx7PWd625kUqO2jmDWu+Hy2PqdFcv1EnpkGCzFiZCeZiBwqhNfbPTLr4AmpmoG5FikARmGMEOBYZVzIfaUSAMLZkfJUXqPGnWb09mp6xKJqVUEscKgQCUF/LhJgyYRyLZy8Pwptlx0w4WVRA5UmUikARKAIbIMDJgYbBiYcm4jCrICjnncdDVdm8sPWlzIsU0d70D+7rQ7gaxxJIQJABczaNZ3GKGst+7Ps9VkDtO+S9YBHYMgI98OAQMEHbmI2J9TQMNfl0/pmfZJ4f9/FszjWZGM99nXnSnEXBAca8P5HVRbMwz/BjuUvRaThcmNbBc5eAS/HeUgXU3uLbsxeBIjBfCHAc0HAbw+H1pvY88zTeFjMV4UHZorF4oRw+CGaT60VqMQF4RLMgxJgJBb6mNdK6mDuZC43L7QkeFVB7AmtPWgSKwJwhwOzF+YHjAG1C9cV1NAnWnCONt7JlYNEsCJ/b5GZ5AJp0zEPxtdn+f2EknBjBxKXesaJj8Aw0UZmZ8H9PHHWMXAF1jAD250WgCMwtAgSRGJEiMBiLGc4PNCgNLwcCsSo5D8ztTe5CxY1H8VAUqPYHcr7zh4VRE9PTvmxORKbhGWiiMkcLGhYvQuNa9u+IK6B2BFt/VASKwBwjYGyFlkAQiRE5boX2ZHyF88BBzGUa9Zj11EoBwqiJ0k+7wjz/OJMQTOov7qCwaOZc0T7hqnxbXAG1Lbh68O4h0DMVgX1FwBiKEEFMUbzTrCKgArQj2oE13ARBFldSeXnrCNCihFe6RX4iUjtzqdiblvxhIhRtw7gVFuYsh22NKqC2hlOPKgJFYD4RENnBwL5lX+6RW2CKSjLhmcbxwbbxFWu4KS8fGwL/kZ9znBB7U4xCgWsFnSasaFHWxvp4juE9mGRzqoDaHJ/uLQJFYP4QsPaSBS6tTSaa/T1zC6LhJ5mIdm8+03mzwfSUZPvUX2wZAcJK0GlzxmhPX8wvzx0W2cKzILSyuT5VQK2PS0uLQBGYPwRMnn1pqv2FsDh0vO+SnfDOE+1BJAXrhYmsoLy8fwhYmNEyOxZNFeDWlZkEHySzEVdAbYRMy4tAEZgHBGhLGjku4SbVWjl61NsinRfPhkgI4uUlWzpgBDwjS4QQVqpi3hkvSt5/tg/jCqjD4NiljZ6mCBSBvUbgcrnAy8O0JQv4CYqazYlJtfdORiBX83SMPWWzNGMIMPdZpNQEYVUzf0on47AIFRVQoCkXgSIwLwjoffMaY6a75lSlmfbM06Et0aiE5pna3ewMIiC+obloxqhErNDJ4KwinNRKdSugVmDovyJQBFYRmMXEWJKwO99I5Z4QNlE0yYT2RBiZYCs0j0gHysvzhQAvPxE7dDzU/In5x4niuhVQQaJUBIrAzCEgAgFt6YOpGW88DZjwOtmcaMiE4WHGY84zGVR5eX4ReE6qbsKvcEnJTrih/2QFFCjKRaAIzBICPO5MoKUtXWC1YrYtEmhcSUNGo7KU+eruJguCwAjQ63ZO3raA8qtyESgCRWCXEdBjflrOyaPrMUkHWf6BliQunrlNPPPGvqaLiYDpAMy2z6mAWswH3LsqAvOAgMmzAoqap2TMwRwZ9f5a/r04LE6e5R+MM1VbCiBLRCtm2wqoJXrivdUiMCMIcHrgVvyV1EdAUb3lZCdcwoXIETdPQNd3KCwvLwIVUMv77HvnRWA/ETg+FxPz7nNJOT2MiZm0pWem7Iphk2oFGRXQNZulZUegAmrZ34DefxHYWwSsq/TqXEKw0PsnPWMY0ZZOSObsYUuqvyVpaRMElnFXBdQyPvXecxHYWwQEYhW1+iO5jGChJtAmO+GJ94BkrLdEW+JaTINKUakIHIlABdSRmLSkCBSB7SNgHEnUcEFBCSahbAgqZzKBdsxbum8KLBSYpFQENkegAmpzfOZnb2taBA4GAXOSjCnxxHtwqnC+MPpm/nGE4KlHgzJvSRibFJeKwNYQqIDaGk49qggUge8jQFu6VzY/Gv5AmFdekol4alarFVFcJIg7pbAmvIBQ2hkCFVA7w62/KgLLhoBAnpbuNnGWtmSVWst7w8ESCr+ajGXTb5BUlPEkW6YeWATWRaACal1YWlgEikAQIHBunfR1YUshPDbppcLIREpBPrmPXz0FJtp+O2mpCOwaAhVQuwZlT1QEFgKBM+QuODRwDbc895OzfdUwYq4TjuiXssHMZ5mEzlkKGKW9QWAuBNTe3HrPWgSKwBQCF0n+UeHPh58U5tiQZIXekP/W6OHwcMvkCa8kpSKwtwhUQO0tvj17EZhlBK6VyokYfnLS94WZ7JKs0Ovz35jT6ZPSoGhSyZaKwP4hUAG1f1j3SkuJwEzd9A+lNjcJ3y0savjLklpz6SxJkWgON0uGpnS1pI8PiwCRpFQE9h+BCqj9x7xXLAL7jcCNckGa0t8lfVb4oeFB70/G/CUeeeLh2W+sKcWlInCwCFRAHSz+vXoR2CsEuHvTgCxTIaQQTWlEdhBFnJASNfyiqYA5TR9PWioChyFw0BsVUAf9BHr9IrB7CFwsp+LgQCi9IPnbhU8ZRh/Lv0eELxk+Xfge4U+FS0VgZhGogJrZR9OKFYEtIXC2HMV89y9J3xPmIj6E0nezbe7S5ZPSnk5MysyXpFQEZh+BCqjZf0azW8PW7KAQ+NFc+A/D3wjTgpjvzpo8GjHwrpmNU4TvGH5buFQE5g6BCqi5e2St8JIicK7c90PCYt99Iem9w6cKD3peMtzBrbckBt4rs10qAnONQAXUXD++Vn7BEeAWbjE/E2P/Mfdq3Ej08GRX6IX5z/PuuKQ89UyobbihgLEF6iFzgEAF1Bw8pFZx6RAQ747nHfPd03P3I6oD4UMo2aYp3TD7zF1KUioCi4dABdTiPdPe0XwicOFUW4Rwzg4ihtOIRHFI8cQCf7+ZDIcIQskCgMx8KSoVgcVFoAJqg2fb4iKwDwhcP9d4VVhUBxNm75n8cHZ4dvK87pjvLp3848Jd8C8glJYHgQqo5XnWvdPZQOD8qQZhI1oDc53I4ClaIesq0ZQIJSGJzFta2dF/RWAZEaiAWsan3nvebwQukwuKe2cF2g8lf/vwqcPIBFqx8ay9xDWc8FJ+DNyfFoHFQKACajGeY+9i9hAwpmT5CgLpb1M9kcPFu0t2wtmBILp4NkygfXjSmu8CQqkITCNQATWNRvNF4NgQ+LH83IJ+vO+MKVm+gkkvxZPP5d8fhS8Q5j7OlPfe5EtFoAhMITCdrYCaRqP5IrB9BAic++ZnIjh8NunNw7ztkkzExKMdXSUbJtpygvhw8qUiUAS2gEAF1BZA6iFFYA0CTHWigfO++2D2/UGYVpRkhSxZceXkhCQyvvTG5Jn1kpSKQBHYKgIVUFtFqsfNBgIHW4uTcnlCibMDwZPNFaI9PSa5a4d54Fn0703JfydcKgJFYIcIVEDtELj+bCkQMCfpN3KnfxEmhO6SdBDh8yfZMJfp7El/K/zycKkIFIFdQqACapeA7GkWBoFL5E6Y75juRHV4YravF2bC+2JSThDXTWpJC04QL0q+y6IHhNJREegB20SgAmqbgPXwhUTgGrkrgugzSd8dZr7j/JDsCgnWSlP6iWzdMvzScKkIFIE9RqACao8B7ulnFoHrpGZPDdN+XpGUKe9MSRFNyTylq2fDmkqiPdCU6ugQQEpFYL8QqIDaL6S3cJ0esucIiAL+lFzlK+GXhG8RPj6MTKh9cDKXDZ8hbJ6S0EPfTb5UBIrAASBQAXUAoPeS+4aASbLWUHpSrvj5MFMdE91pk0fGme6fzMXC1lm6V9K3h0tFoAjMAAIVUDPwEFqFXUXgzDkbj7r3JaUVWYX2NsnTipJMLPxnuXRC6UIpuF/YsUlKO0egvywCu49ABdTuY9oz7i8CJsMyy90ul31r+NPhR4cvEkbGjV6QzC+HOTmcJ+l9whVKAaFUBGYZgQqoWX46rdtGCJwqO04IPzds4b63JX18+GfCg8xJukE2CLBfSWrMSYy8ZEtFoAjMAwL7JaDmAYvWcbYR+PFUj6mOi/c3kv/z8K+GB70rGU4OvPMsZSGqgwm2NKjsKhWBIjBvCFRAzdsTW676XjK3K86dqN//mjxnB4In2RWiOXGCOGe2rDrLycG6SwRYikpFoAjMMwIVUPP89Baz7jfObT05/OIwrUik8IsmP+i1yXCCOGPSy4dFffjnpHtHPXMRKAIHgkAF1IHA3ouuQeAO2eZxJxDrs5O/dVg4oSQT7uGiPDDdCTdkLpPArMae7C8XgSKwoAhUQC3og52D27pz6siTjlB6bPLmLCVZoY/lv8X9aE4WAeShx3TX8aQAUyoC20Bgrg+tgJrrxzdXlTc59hGpMeFDKD0y+eEKnuzkzfn3++ErhM8btrjf+5OWikARWFIEKqCW9MHv021fKtc5MWxukvBCv5O8eUhJJkIIvSEZkR0sV/FzyXOIMJcp2VIRKALLjkAF1JK/AXtw+zQgE2U/knO/M/ywsOgOSSZfyj+mOuNJ1lq6arYtX2FZi2RLRaAIFIHvI1AB9X0smtsZAhwXrpafcvfmuMBUx8uOmS7Fk8/mn4X9bprUpFnCiZAirFJUKgJFoAisj0AF1Pq4tPToCJij9JwcxsWb67eYdwRQiiaWsDCedKVsnCtsYT8Ta5MtFYHdQqDnWXQEKqAW/Qnv3v2dJqciaLh8E0rmKN0oZUMo/V3yNKfLJD192HjSXyX9TrhUBIpAEdg2AhVQ24Zs6X7ANMck99Xc+aPC5igJuprs5JOTyeSk8MXDNCrzk96RfKkIFIEicMwILLKAOmZwlvQEp8t9i/bNm+6byT8zfK3woFckYzG/45KeI3zXsFBESUpFoAgUgd1DoAJq97Cc5zP9cCp/p/CLwv8WtoifyOAcILI5MR+JuzjhxcnhcQrLRaAIFIG9RKACai/Rne1znzLVE1zV2NHXk//jsDWTkqzQa/LfMhW88UR0MMnWXKYUl/YcgV6gCBSBSQXUcr0EHB3+NLd8cvhb4QeGjR8lWaFX5r81lC6Q9BfDFvoT+SHZUhEoAkVgfxGogNpfvA/qauLemaPE0eFWqcRZwsgY06uToSkZU7pm8tZQ+nDSUhEoAkVgJwjFJLSHAAAGQ0lEQVTs2m8qoHYNypk6kcgNAqyK0DDi3g13cBWlKd0lmTOFfylMU0pSKgJFoAjMDgIVULPzLHajJuYlfSAnEvvu8UmFE0oy+Vr+cYAwj2loSsacaFDZVSoCRaAIzB4CFVCz90y2UyNjSuYpPS8/MqYkssMFkx/0+mQILfOWrp+8kENJDpZ69SJQBIrAVhCogNoKSrN1DFfvX0+VXho2pmSekjEkXnkpmtCcrpGMbTHyCC/HpahUBIpAEZgfBCqg5uNZnTrVvHlYRAfzlP4s+WuHB5k8S5OiUVmd9lXZ0RBDAaFUBHYXgZ5tPxGogNpPtLd/Lea55+dnxpAsSzEd0eFNKTemdIakygVjNZ8pm6UiUASKwPwjUAE1e8/weqnSs8JjTOmGyQ/iEi7iw4+k4MphY0pfTFoqAkWgCCwcAhVQu/tId3K2C+dHDw9booJLuHlIN8m2MSTeeMaamPeEI+ISbjFAZr4cUioCRaAILC4CFVAH92xvm0tbtkKcOwFXj882IqhoRlfMBjfx6yZ9Rrgu4QGhVASKwPIgUAG1f8/aWNEtc7kXhmlKT0jK/TvJhFB6bDJXCVtLydjSW5IvFYH9Q6BXKgIzhkAF1N4+EONJnBfek8t8PvyUsPlISSaiPJgse6VsEEp3TPrGcKkIFIEiUASCQAVUQNhFMkeJ9vPinPNTYeNJJyS9WBiJh2eeksX9zp4C4YasOptsqQgUgSJQBKYR2IaAmv5Z81MInC35W4e5g3NeeFTyxo2UJzsxzmT9JF53Z0yBeUqWuEi2VASKQBEoAhshUAG1ETKbl1vIj/ZjgixN6ck5fNodnOv3g1JmLaVzJrUCrXlLyZaKQBEoAkVgKwhUQG0Fpe8dc9okvxd+e5hH3UlJhRRKskLGlG6fnLWUOETcO/mupRQQZoFahyJQBOYPgQqojZ+ZeUhi2d0jh9CIvpL0AeGfDg96TTIW+LNshTElnnldSymglIpAESgCx4pABdSRCHJgeHaKjR29NulDwiI3JJl8Kf/EueOJZ9kKq85yhPhcyktFoAgUgT1AYHlPWQE1mTDd8bwzjvSJyWTyrvCNw8x0SSbvm0wmXMWvmdSif8x61lbKZqkIFIEiUAT2CoFlFVCXDqAmzDLHMd3xvLOEBYeG7JpwfDBHiTbFRVykcKvQ2lcuAkWgCBSBfUBgWQTUTwZLS1WcnFQUh3ckZaY7X9JBFvfjbcd0J8IDL715cAcf9W9aBIpAEVgoBBZZQF0wT+o54c+EPxq2JMVZkk4TTeluKeDk8AtJzVdKUioCRaAIFIGDRmCRBNR1AubDwn8dpiV9IKn1lAifZA8RTYk33jlSQlMSSbxODgGjVAT2HYFesAhsgsA8CygakbEjTgwE0ktynyeGLx9eSzQoE2e5gnMdv28O+GS4VASKQBEoAjOKwDwJKGGCaD7GjwgkY0q87y6yAbYfTDmNiunup5I3cdZk2mRLRaAIFIEiMOsIzLiAmlwhABpH+npSZjiRHHjgZXNdEjWcEPvZ7L1Q+O5hc5mSlIpAESgCRWCeEJhFAWUhP0tT0JLeHDCNI1lNNtl1iYmPxx138EvkCOY741DJlopAESgCRWBeEZgFAcVEJ3KDKA3fCpDCBY1Jstlcl0yovV/2CDtEMJmzRFClqFQEZgOB1qIIFIFjQ+AgBNSPpcr3DH88LOgqwSJyg0X7xL9L8br0tpT+bpj7+LmT3j/8znCpCBSBIlAEFhCB/RJQzHRWi/12MPxs+MFhQsayFcmuSyI8vDR7bhc+a5h3nrh4H0q+VASKQBEoAnuGwGyceC8E1PG5NQ4KhBIHB2Y76ZVSforwZsQZ4qk54OfDpwtb+O+JST8dLhWBIlAEisASIbBbAurXghm3b6GEvpz834cJJUJqM7NdDluJEP6kZARjPU1SMfFel7RUBIpAESgCS4zATgWU5SeskyTYKm+7pwdDE2fXhhJK8bpkdVkhhriDixDOc6/BWNeFaiYLW6kiUASKwJ4jsB0BdbnURlggY0kW8DMeNB1sNbs3pfdmr3lM50l65bBz1R08QJSKQBEoAkXgSAQ2E1BMcyfkJ7QjQVX/Jvm7ho0lJTkqfTVHcIa4YVKmu4snfWD4H8OlIlAEisDBINCrzg0C/x8AAP//sEL/7QAAAAZJREFUAwAixJLPYlMF/gAAAABJRU5ErkJggg==\"}]', 1, 1, '2026-07-27 09:56:20', '2026-07-27 09:56:20');
INSERT INTO `edit_certificate` (`Edit_certificate_ID`, `template_id`, `Services_type_Id`, `service_key`, `template_name`, `page_size`, `font_family`, `theme_key`, `logo_src`, `logo_block`, `content_block`, `text_blocks`, `signature_blocks`, `is_selected`, `User_id`, `created_at`, `updated_at`) VALUES
(5, 'certificate-1785146217-8427b12d', 2, 'tax_filing_vat', 'Tax Filing - VAT Certificate', 'A4', 'arial', 'none', 'data:image/jpeg;base64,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', '{\"x\":346,\"y\":72,\"size\":102}', '{\"x\":100,\"y\":352,\"width\":540,\"text\":\"\",\"fontSize\":30,\"bold\":false,\"align\":\"center\",\"color\":\"#0f172a\"}', '[{\"id\":\"default-title\",\"x\":120,\"y\":220,\"width\":554,\"text\":\"CERTIFICATE OF SERVICE COMPLETION\",\"fontSize\":24,\"bold\":true,\"align\":\"center\",\"color\":\"#000000\"},{\"id\":\"default-body\",\"x\":124,\"y\":304,\"width\":548,\"text\":\"This is to certify that\\n\\n[CLIENT NAME]\\n\\nhas successfully completed the [SERVICE TYPE]\\nprovided by [COMPANY NAME].\\n\\nThe service covered the period from [START DATE] to [END DATE],\\nand has been completed in accordance with professional accounting standards.\\n\\nThis certificate is issued as proof that the required service has been duly completed.\\n\\nIssued this [DATE]\\n\\n[COMPANY NAME]\",\"fontSize\":18,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"},{\"id\":\"default-footer\",\"x\":124,\"y\":1011,\"width\":548,\"text\":\"Certificate ID: [CERTIFICATE ID]\",\"fontSize\":14,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"}]', '[{\"id\":\"default-authorized-signature\",\"x\":474,\"y\":938,\"width\":220,\"label\":\"[AUTHORIZED SIGNATORY NAME]\\nAuthorized Representative\",\"fontSize\":11,\"color\":\"#000000\",\"signatureSrc\":\"data:image/png;base64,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\"}]', 1, 1, '2026-07-27 09:56:57', '2026-07-27 09:56:57');
INSERT INTO `edit_certificate` (`Edit_certificate_ID`, `template_id`, `Services_type_Id`, `service_key`, `template_name`, `page_size`, `font_family`, `theme_key`, `logo_src`, `logo_block`, `content_block`, `text_blocks`, `signature_blocks`, `is_selected`, `User_id`, `created_at`, `updated_at`) VALUES
(6, 'certificate-1785146241-96c3642a', 4, 'bookkeeping', 'Book Keeping Certificate', 'A4', 'arial', 'none', 'data:image/jpeg;base64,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', '{\"x\":346,\"y\":72,\"size\":102}', '{\"x\":100,\"y\":352,\"width\":540,\"text\":\"\",\"fontSize\":30,\"bold\":false,\"align\":\"center\",\"color\":\"#0f172a\"}', '[{\"id\":\"default-title\",\"x\":120,\"y\":220,\"width\":554,\"text\":\"CERTIFICATE OF SERVICE COMPLETION\",\"fontSize\":24,\"bold\":true,\"align\":\"center\",\"color\":\"#000000\"},{\"id\":\"default-body\",\"x\":124,\"y\":304,\"width\":548,\"text\":\"This is to certify that\\n\\n[CLIENT NAME]\\n\\nhas successfully completed the [SERVICE TYPE]\\nprovided by [COMPANY NAME].\\n\\nThe service covered the period from [START DATE] to [END DATE],\\nand has been completed in accordance with professional accounting standards.\\n\\nThis certificate is issued as proof that the required service has been duly completed.\\n\\nIssued this [DATE]\\n\\n[COMPANY NAME]\",\"fontSize\":18,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"},{\"id\":\"default-footer\",\"x\":124,\"y\":1011,\"width\":548,\"text\":\"Certificate ID: [CERTIFICATE ID]\",\"fontSize\":14,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"}]', '[{\"id\":\"default-authorized-signature\",\"x\":474,\"y\":938,\"width\":220,\"label\":\"[AUTHORIZED SIGNATORY NAME]\\nAuthorized Representative\",\"fontSize\":11,\"color\":\"#000000\",\"signatureSrc\":\"data:image/png;base64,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\"}]', 1, 1, '2026-07-27 09:57:21', '2026-07-27 09:57:21');
INSERT INTO `edit_certificate` (`Edit_certificate_ID`, `template_id`, `Services_type_Id`, `service_key`, `template_name`, `page_size`, `font_family`, `theme_key`, `logo_src`, `logo_block`, `content_block`, `text_blocks`, `signature_blocks`, `is_selected`, `User_id`, `created_at`, `updated_at`) VALUES
(7, 'certificate-1785146263-2553a6dc', 3, 'auditing', 'Auditing Certificate', 'A4', 'arial', 'none', 'data:image/jpeg;base64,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', '{\"x\":346,\"y\":72,\"size\":102}', '{\"x\":100,\"y\":352,\"width\":540,\"text\":\"\",\"fontSize\":30,\"bold\":false,\"align\":\"center\",\"color\":\"#0f172a\"}', '[{\"id\":\"default-title\",\"x\":120,\"y\":220,\"width\":554,\"text\":\"CERTIFICATE OF SERVICE COMPLETION\",\"fontSize\":24,\"bold\":true,\"align\":\"center\",\"color\":\"#000000\"},{\"id\":\"default-body\",\"x\":124,\"y\":304,\"width\":548,\"text\":\"This is to certify that\\n\\n[CLIENT NAME]\\n\\nhas successfully completed the [SERVICE TYPE]\\nprovided by [COMPANY NAME].\\n\\nThe service covered the period from [START DATE] to [END DATE],\\nand has been completed in accordance with professional accounting standards.\\n\\nThis certificate is issued as proof that the required service has been duly completed.\\n\\nIssued this [DATE]\\n\\n[COMPANY NAME]\",\"fontSize\":18,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"},{\"id\":\"default-footer\",\"x\":124,\"y\":1011,\"width\":548,\"text\":\"Certificate ID: [CERTIFICATE ID]\",\"fontSize\":14,\"bold\":false,\"align\":\"left\",\"color\":\"#000000\"}]', '[{\"id\":\"default-authorized-signature\",\"x\":474,\"y\":938,\"width\":220,\"label\":\"[AUTHORIZED SIGNATORY NAME]\\nAuthorized Representative\",\"fontSize\":11,\"color\":\"#000000\",\"signatureSrc\":\"data:image/png;base64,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\"}]', 1, 1, '2026-07-27 09:57:43', '2026-07-27 09:57:43');

-- --------------------------------------------------------

--
-- Table structure for table `messages`
--

CREATE TABLE `messages` (
  `Message_ID` int(11) NOT NULL,
  `sender_id` int(11) NOT NULL,
  `receiver_id` int(11) NOT NULL,
  `message_text` text NOT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `notifications`
--

CREATE TABLE `notifications` (
  `notifications_ID` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `sender_id` int(11) DEFAULT NULL,
  `type` varchar(50) DEFAULT NULL,
  `message` text DEFAULT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `password_reset_throttle`
--

CREATE TABLE `password_reset_throttle` (
  `Password_reset_throttle_ID` int(11) NOT NULL,
  `email_hash` char(64) NOT NULL COMMENT 'sha256 of the lowercased address, never the address itself',
  `failed_attempts` int(11) NOT NULL DEFAULT 0 COMMENT 'Wrong verification codes entered since the current code was sent',
  `blocked_until` datetime DEFAULT NULL COMMENT 'No code may be sent or verified for this address until it passes',
  `send_count` int(11) NOT NULL DEFAULT 0 COMMENT 'Codes sent inside the current window',
  `send_window_started_at` datetime DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `payment`
--

CREATE TABLE `payment` (
  `payment_ID` int(11) NOT NULL,
  `Client_ID` int(11) NOT NULL,
  `appointment_ID` int(11) DEFAULT NULL,
  `payment_type_ID` int(11) NOT NULL,
  `screenshot` varchar(500) NOT NULL COMMENT 'File path or URL of payment screenshot',
  `reference_number` varchar(100) DEFAULT NULL,
  `Status_ID` int(11) NOT NULL,
  `action_by` int(11) DEFAULT NULL,
  `Date` date NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `payment`
--

INSERT INTO `payment` (`payment_ID`, `Client_ID`, `appointment_ID`, `payment_type_ID`, `screenshot`, `reference_number`, `Status_ID`, `action_by`, `Date`) VALUES
(1, 11, 1, 2, 'uploads/payment_receipts/payment_11_dabbe72ffe14b2f3_Screenshot_2025-08-12_202700.png', '4353431324543', 29, 24, '2026-07-07');

-- --------------------------------------------------------

--
-- Table structure for table `payment_type`
--

CREATE TABLE `payment_type` (
  `payment_type_ID` int(11) NOT NULL,
  `type_name` varchar(50) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `payment_type`
--

INSERT INTO `payment_type` (`payment_type_ID`, `type_name`, `description`, `created_at`) VALUES
(1, 'Bank', 'Payment via bank transfer', '2026-04-30 22:57:37'),
(2, 'GCash', 'Payment via GCash e-wallet', '2026-04-30 22:57:37'),
(3, 'Cash', 'Payment via cash', '2026-04-30 22:57:37'),
(4, 'ePay/Landbank', 'Payment via ePay/Landbank', '2026-04-30 22:57:37');

-- --------------------------------------------------------

--
-- Table structure for table `permissions`
--

CREATE TABLE `permissions` (
  `permission_id` int(11) NOT NULL,
  `module_key` varchar(100) NOT NULL,
  `action_key` varchar(100) NOT NULL DEFAULT '',
  `permission_name` varchar(191) NOT NULL,
  `User_ID` int(11) DEFAULT NULL COMMENT 'Admin who created this permission (not part of permission logic). Access control is via role_permissions.'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `permissions`
--

INSERT INTO `permissions` (`permission_id`, `module_key`, `action_key`, `permission_name`, `User_ID`) VALUES
(58, 'dashboard', '', 'dashboard', 1),
(59, 'user-management', '', 'user-management', 1),
(60, 'user-management', 'view', 'user-management.view', 1),
(61, 'user-management', 'edit', 'user-management.edit', 1),
(62, 'user-management', 'add-user', 'user-management.add-user', 1),
(63, 'user-management', 'account-status', 'user-management.account-status', 1),
(64, 'permissions', '', 'permissions', 1),
(65, 'settings', '', 'settings', 1),
(66, 'client-management', '', 'client-management', 1),
(67, 'client-management', 'view', 'client-management.view', 1),
(68, 'client-management', 'edit', 'client-management.edit', 1),
(69, 'client-management', 'add-new-client', 'client-management.add-new-client', 1),
(70, 'client-management', 'location', 'client-management.location', 1),
(71, 'client-management', 'file-upload', 'client-management.file-upload', 1),
(72, 'client-management', 'account-status', 'client-management.account-status', 1),
(73, 'new-client-management', '', 'new-client-management', 1),
(74, 'documents', '', 'documents', 1),
(75, 'documents', 'upload', 'documents.upload', 1),
(76, 'documents', 'view-only', 'documents.view-only', 1),
(77, 'certificate', '', 'certificate', 1),
(78, 'certificate', 'edit', 'certificate.edit', 1),
(79, 'certificate', 'remove', 'certificate.remove', 1),
(80, 'certificate', 'remove-auto-send', 'certificate.remove-auto-send', 1),
(81, 'edit-certificate', '', 'edit-certificate', 1),
(82, 'edit-certificate', 'header-tools-properties', 'edit-certificate.header-tools-properties', 1),
(83, 'business-status', '', 'business-status', 1),
(84, 'appointments', '', 'appointments', 1),
(85, 'appointments', 'approve', 'appointments.approve', 1),
(86, 'appointments', 'decline', 'appointments.decline', 1),
(87, 'appointments', 'view-files', 'appointments.view-files', 1),
(88, 'scheduling', '', 'scheduling', 1),
(89, 'scheduling', 'approve', 'scheduling.approve', 1),
(90, 'scheduling', 'decline', 'scheduling.decline', 1),
(91, 'scheduling', 'reschedule', 'scheduling.reschedule', 1),
(92, 'scheduling', 'configure-times', 'scheduling.configure-times', 1),
(93, 'tasks', '', 'tasks', 1),
(94, 'tasks', 'create-task', 'tasks.create-task', 1),
(95, 'tasks', 'client-appointments', 'tasks.client-appointments', 1),
(96, 'tasks', 'task-limit', 'tasks.task-limit', 1),
(97, 'tasks', 'edit-step', 'tasks.edit-step', 1),
(98, 'tasks', 'remove-step', 'tasks.remove-step', 1),
(99, 'calendar', '', 'calendar', 1),
(100, 'work-update', '', 'work-update', 1),
(101, 'work-update', 'check-steps', 'work-update.check-steps', 1),
(102, 'work-update', 'approve', 'work-update.approve', 1),
(103, 'work-update', 'history', 'work-update.history', 1),
(104, 'work-update', 'edit', 'work-update.edit', 1),
(105, 'work-update', 'mark-done', 'work-update.mark-done', 1),
(106, 'work-update', 'decline', 'work-update.decline', 1),
(107, 'work-update', 'remarks', 'work-update.remarks', 1),
(108, 'work-update', 'archive', 'work-update.archive', 1),
(109, 'work-update', 'restore', 'work-update.restore', 1),
(110, 'messaging', '', 'messaging', 1),
(111, 'reports', '', 'reports', 1),
(112, 'client-account', '', 'client-account', 1),
(113, 'payment', '', 'payment', 1),
(114, 'payment-methods', '', 'payment-methods', 1),
(115, 'messaging', 'contact-admin', 'messaging.contact-admin', 1),
(116, 'messaging', 'contact-secretary', 'messaging.contact-secretary', 1),
(117, 'messaging', 'contact-accountant', 'messaging.contact-accountant', 1),
(118, 'messaging', 'contact-client', 'messaging.contact-client', 1),
(119, 'client-reports', '', 'client-reports', 1),
(120, 'client-reports', 'upload', 'client-reports.upload', 1),
(121, 'client-reports', 'view-only', 'client-reports.view-only', 1);

-- --------------------------------------------------------

--
-- Table structure for table `role`
--

CREATE TABLE `role` (
  `Role_id` int(11) NOT NULL,
  `Role_name` varchar(100) NOT NULL,
  `Permission_page_status_id` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `role`
--

INSERT INTO `role` (`Role_id`, `Role_name`, `Permission_page_status_id`) VALUES
(1, 'Admin', 25),
(2, 'Secretary', 25),
(3, 'Accountant', 25),
(4, 'Client', 25),
(5, 'gawgaw', 25);

-- --------------------------------------------------------

--
-- Table structure for table `role_permissions`
--

CREATE TABLE `role_permissions` (
  `role_permissions_ID` int(11) NOT NULL,
  `Role_id` int(11) NOT NULL,
  `permission_id` int(11) NOT NULL,
  `is_allowed` tinyint(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `role_permissions`
--

INSERT INTO `role_permissions` (`role_permissions_ID`, `Role_id`, `permission_id`, `is_allowed`) VALUES
(225, 1, 58, 1),
(226, 2, 58, 1),
(227, 3, 58, 1),
(228, 4, 58, 1),
(229, 1, 59, 1),
(230, 2, 59, 0),
(231, 3, 59, 0),
(232, 4, 59, 0),
(233, 1, 60, 1),
(234, 2, 60, 0),
(235, 3, 60, 0),
(236, 4, 60, 0),
(237, 1, 61, 1),
(238, 2, 61, 0),
(239, 3, 61, 0),
(240, 4, 61, 0),
(241, 1, 62, 1),
(242, 2, 62, 0),
(243, 3, 62, 0),
(244, 4, 62, 0),
(245, 1, 63, 1),
(246, 2, 63, 0),
(247, 3, 63, 0),
(248, 4, 63, 0),
(249, 1, 64, 1),
(250, 2, 64, 0),
(251, 3, 64, 0),
(252, 4, 64, 0),
(253, 1, 65, 1),
(254, 2, 65, 0),
(255, 3, 65, 0),
(256, 4, 65, 0),
(257, 1, 66, 1),
(258, 2, 66, 1),
(259, 3, 66, 0),
(260, 4, 66, 0),
(261, 1, 67, 1),
(262, 2, 67, 1),
(263, 3, 67, 0),
(264, 4, 67, 0),
(265, 1, 68, 1),
(266, 2, 68, 0),
(267, 3, 68, 0),
(268, 4, 68, 0),
(269, 1, 69, 1),
(270, 2, 69, 0),
(271, 3, 69, 0),
(272, 4, 69, 0),
(273, 1, 70, 1),
(274, 2, 70, 1),
(275, 3, 70, 0),
(276, 4, 70, 0),
(277, 1, 71, 1),
(278, 2, 71, 1),
(279, 3, 71, 0),
(280, 4, 71, 0),
(281, 1, 72, 1),
(282, 2, 72, 0),
(283, 3, 72, 0),
(284, 4, 72, 0),
(285, 1, 73, 1),
(286, 2, 73, 0),
(287, 3, 73, 0),
(288, 4, 73, 0),
(289, 1, 74, 1),
(290, 2, 74, 1),
(291, 3, 74, 0),
(292, 4, 74, 0),
(293, 1, 75, 1),
(294, 2, 75, 0),
(295, 3, 75, 0),
(296, 4, 75, 0),
(297, 1, 76, 1),
(298, 2, 76, 1),
(299, 3, 76, 0),
(300, 4, 76, 0),
(301, 1, 77, 1),
(302, 2, 77, 0),
(303, 3, 77, 0),
(304, 4, 77, 0),
(305, 1, 78, 1),
(306, 2, 78, 0),
(307, 3, 78, 0),
(308, 4, 78, 0),
(309, 1, 79, 1),
(310, 2, 79, 0),
(311, 3, 79, 0),
(312, 4, 79, 0),
(313, 1, 80, 1),
(314, 2, 80, 0),
(315, 3, 80, 0),
(316, 4, 80, 0),
(317, 1, 81, 1),
(318, 2, 81, 0),
(319, 3, 81, 0),
(320, 4, 81, 0),
(321, 1, 82, 1),
(322, 2, 82, 0),
(323, 3, 82, 0),
(324, 4, 82, 0),
(325, 1, 83, 1),
(326, 2, 83, 1),
(327, 3, 83, 0),
(328, 4, 83, 0),
(329, 1, 84, 1),
(330, 2, 84, 1),
(331, 3, 84, 0),
(332, 4, 84, 0),
(333, 1, 85, 1),
(334, 2, 85, 1),
(335, 3, 85, 0),
(336, 4, 85, 0),
(337, 1, 86, 1),
(338, 2, 86, 1),
(339, 3, 86, 0),
(340, 4, 86, 0),
(341, 1, 87, 1),
(342, 2, 87, 1),
(343, 3, 87, 0),
(344, 4, 87, 0),
(345, 1, 88, 1),
(346, 2, 88, 0),
(347, 3, 88, 0),
(348, 4, 88, 0),
(349, 1, 89, 1),
(350, 2, 89, 0),
(351, 3, 89, 0),
(352, 4, 89, 0),
(353, 1, 90, 1),
(354, 2, 90, 0),
(355, 3, 90, 0),
(356, 4, 90, 0),
(357, 1, 91, 1),
(358, 2, 91, 0),
(359, 3, 91, 0),
(360, 4, 91, 0),
(361, 1, 92, 1),
(362, 2, 92, 0),
(363, 3, 92, 0),
(364, 4, 92, 0),
(365, 1, 93, 1),
(366, 2, 93, 1),
(367, 3, 93, 0),
(368, 4, 93, 0),
(369, 1, 94, 1),
(370, 2, 94, 1),
(371, 3, 94, 0),
(372, 4, 94, 0),
(373, 1, 95, 1),
(374, 2, 95, 1),
(375, 3, 95, 0),
(376, 4, 95, 0),
(377, 1, 96, 1),
(378, 2, 96, 0),
(379, 3, 96, 0),
(380, 4, 96, 0),
(381, 1, 97, 1),
(382, 2, 97, 1),
(383, 3, 97, 0),
(384, 4, 97, 0),
(385, 1, 98, 1),
(386, 2, 98, 1),
(387, 3, 98, 0),
(388, 4, 98, 0),
(389, 1, 99, 1),
(390, 2, 99, 1),
(391, 3, 99, 1),
(392, 4, 99, 0),
(393, 1, 100, 1),
(394, 2, 100, 1),
(395, 3, 100, 1),
(396, 4, 100, 0),
(397, 1, 101, 1),
(398, 2, 101, 1),
(399, 3, 101, 1),
(400, 4, 101, 0),
(401, 1, 102, 1),
(402, 2, 102, 1),
(403, 3, 102, 0),
(404, 4, 102, 0),
(405, 1, 103, 1),
(406, 2, 103, 1),
(407, 3, 103, 1),
(408, 4, 103, 0),
(409, 1, 104, 1),
(410, 2, 104, 1),
(411, 3, 104, 1),
(412, 4, 104, 0),
(413, 1, 105, 1),
(414, 2, 105, 1),
(415, 3, 105, 0),
(416, 4, 105, 0),
(417, 1, 106, 1),
(418, 2, 106, 1),
(419, 3, 106, 1),
(420, 4, 106, 0),
(421, 1, 107, 1),
(422, 2, 107, 1),
(423, 3, 107, 1),
(424, 4, 107, 0),
(425, 1, 108, 1),
(426, 2, 108, 1),
(427, 3, 108, 1),
(428, 4, 108, 0),
(429, 1, 109, 1),
(430, 2, 109, 1),
(431, 3, 109, 1),
(432, 4, 109, 0),
(433, 1, 110, 1),
(434, 2, 110, 1),
(435, 3, 110, 1),
(436, 4, 110, 1),
(437, 1, 111, 1),
(438, 2, 111, 1),
(439, 3, 111, 0),
(440, 4, 111, 0),
(441, 1, 112, 1),
(442, 2, 112, 0),
(443, 3, 112, 0),
(444, 4, 112, 1),
(445, 1, 113, 1),
(446, 2, 113, 0),
(447, 3, 113, 0),
(448, 4, 113, 0),
(449, 1, 114, 1),
(450, 2, 114, 0),
(451, 3, 114, 0),
(452, 4, 114, 0),
(453, 1, 115, 1),
(454, 2, 115, 1),
(455, 3, 115, 1),
(456, 4, 115, 1),
(457, 1, 116, 1),
(458, 2, 116, 1),
(459, 3, 116, 1),
(460, 4, 116, 1),
(461, 1, 117, 1),
(462, 2, 117, 1),
(463, 3, 117, 1),
(464, 4, 117, 1),
(465, 1, 118, 1),
(466, 2, 118, 1),
(467, 3, 118, 1),
(468, 4, 118, 0),
(469, 1, 119, 1),
(470, 2, 119, 1),
(471, 3, 119, 0),
(472, 4, 119, 0),
(473, 1, 120, 1),
(474, 2, 120, 1),
(475, 3, 120, 0),
(476, 4, 120, 0),
(477, 1, 121, 1),
(478, 2, 121, 1),
(479, 3, 121, 0),
(480, 4, 121, 0);

-- --------------------------------------------------------

--
-- Table structure for table `services_type`
--

CREATE TABLE `services_type` (
  `Services_type_Id` int(11) NOT NULL,
  `Name` varchar(150) NOT NULL,
  `description` varchar(150) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `services_type`
--

INSERT INTO `services_type` (`Services_type_Id`, `Name`, `description`) VALUES
(1, 'Tax Filing', 'Non-VAT'),
(2, 'Tax Filing', 'VAT'),
(3, 'Auditing', NULL),
(4, 'Book Keeping', NULL),
(5, 'Processing', NULL);

-- --------------------------------------------------------

--
-- Table structure for table `settings`
--

CREATE TABLE `settings` (
  `Settings_ID` int(11) NOT NULL,
  `setting_key` varchar(100) DEFAULT NULL,
  `setting_value` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `settings`
--

INSERT INTO `settings` (`Settings_ID`, `setting_key`, `setting_value`) VALUES
(1, 'max_password_length', '64'),
(2, 'password_expiry_days', '90'),
(3, 'session_timeout_minutes', '30'),
(4, 'lockout_attempts', '5'),
(5, 'lockout_duration_minutes', '15'),
(6, 'login_verification_enabled', '0'),
(7, 'lockout_block_threshold', '2'),
(771, 'system_company_name', 'Guibone Accounting Services (GAS)'),
(773, 'send_client_status_emails', '0'),
(774, 'smtp_host', 'smtp.gmail.com'),
(775, 'smtp_port', '587'),
(776, 'smtp_username', 'nacaya.michael123@gmail.com'),
(777, 'smtp_password', 'tjqt pfnr xnyj mmmv'),
(1051, 'allow_client_self_signup', '1'),
(1052, 'allow_client_appointments', '1'),
(1053, 'allow_client_consultations', '1'),
(1054, 'support_email', 'support@gmail.com'),
(1055, 'system_notice', ''),
(1130, 'task_reminder_interval_hours', '4'),
(1131, 'task_reminder_interval_minutes', '0'),
(1132, 'rate_limit_enabled', '0'),
(1133, 'rate_limit_max_requests', '100'),
(1134, 'rate_limit_window_seconds', '60'),
(1135, 'rate_limit_login_max_requests', '10'),
(1136, 'rate_limit_login_window_seconds', '60'),
(1137, 'rate_limit_message', 'Too many requests. Please wait a moment and try again.'),
(1138, 'rate_limit_login_message', 'Too many login attempts. Please wait a moment and try again.'),
(1139, 'feature_options', '[]'),
(2779, 'user_specialization_assignments', '{\"users\":{\"35\":[4],\"36\":[2],\"37\":[1],\"38\":[3]}}'),
(3198, 'specialization_management_settings', '{\"specializations\":{\"1\":{\"disabled\":false,\"service_ids\":[1,2]},\"2\":{\"disabled\":false,\"service_ids\":[3]},\"3\":{\"disabled\":false,\"service_ids\":[4]},\"4\":{\"disabled\":false,\"service_ids\":[1,2,3,4,5]}}}'),
(3441, 'role_management_settings', '{\"roles\":{\"4\":{\"disabled\":false},\"3\":{\"disabled\":false},\"2\":{\"disabled\":false},\"1\":{\"disabled\":false},\"5\":{\"disabled\":false,\"specialization_type_ids\":[4]}}}');

-- --------------------------------------------------------

--
-- Table structure for table `specialization_type`
--

CREATE TABLE `specialization_type` (
  `specialization_type_ID` int(11) NOT NULL,
  `Name` varchar(150) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `specialization_type`
--

INSERT INTO `specialization_type` (`specialization_type_ID`, `Name`) VALUES
(4, 'Accounting Operations'),
(2, 'Auditing Operations'),
(3, 'Book Keeping Operations'),
(1, 'Tax Filing Operations');

-- --------------------------------------------------------

--
-- Table structure for table `status`
--

CREATE TABLE `status` (
  `Status_id` int(11) NOT NULL,
  `Status_group` varchar(100) NOT NULL,
  `Status_name` varchar(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `status`
--

INSERT INTO `status` (`Status_id`, `Status_group`, `Status_name`) VALUES
(7, 'APPOINTMENT', 'Approved'),
(6, 'APPOINTMENT', 'Pending'),
(8, 'APPOINTMENT', 'Reject'),
(9, 'APPOINTMENT', 'Reschedule'),
(17, 'BUSINESS', 'Pending'),
(18, 'BUSINESS', 'Registered'),
(19, 'BUSINESS', 'Unregistered'),
(1, 'CLIENT', 'Active'),
(2, 'CLIENT', 'Inactive'),
(14, 'CONSULTATION', 'Approved'),
(15, 'CONSULTATION', 'Pending'),
(16, 'CONSULTATION', 'Reject'),
(23, 'DOCUMENTS', 'Expired'),
(22, 'DOCUMENTS', 'Renewed'),
(3, 'EMPLOYMENT', 'Active'),
(4, 'EMPLOYMENT', 'Inactive'),
(5, 'EMPLOYMENT', 'Resigned'),
(31, 'PAYMENT', 'Due Today'),
(33, 'PAYMENT', 'Last Day Extension'),
(27, 'PAYMENT', 'Paid'),
(32, 'PAYMENT', 'Penalty'),
(26, 'PAYMENT', 'Pending'),
(29, 'PAYMENT', 'Processing'),
(28, 'PAYMENT', 'Reject'),
(25, 'PERMISSION_PAGE', 'Locked'),
(24, 'PERMISSION_PAGE', 'Unlocked'),
(13, 'TASK', 'Cancelled'),
(12, 'TASK', 'Completed'),
(11, 'TASK', 'In Progress'),
(20, 'TASK', 'Incomplete'),
(10, 'TASK', 'Not Started'),
(21, 'TASK', 'Overdue');

-- --------------------------------------------------------

--
-- Table structure for table `user`
--

CREATE TABLE `user` (
  `User_id` int(11) NOT NULL,
  `Username` varchar(100) NOT NULL,
  `Password` varchar(255) NOT NULL COMMENT 'bcrypt (60 chars). Sized at 255 so a future PASSWORD_DEFAULT such as Argon2id (~96) cannot be silently truncated. Legacy 64-char SHA-256 hashes are re-hashed to bcrypt on next successful login.',
  `Password_changed_at` datetime DEFAULT current_timestamp(),
  `Failed_login_attempts` int(11) NOT NULL DEFAULT 0,
  `Locked_until` datetime DEFAULT NULL,
  `Force_password_reset` tinyint(1) NOT NULL DEFAULT 0,
  `Lockout_count` int(11) NOT NULL DEFAULT 0 COMMENT 'How many times the lockout_duration_minutes lockout has been applied to this account since the last successful login or unblock.',
  `Account_blocked` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Set once Lockout_count goes past the lockout_block_threshold setting. Never clears on its own - only an administrator can unblock.',
  `Role_id` int(11) DEFAULT NULL,
  `Employment_status_id` int(11) DEFAULT NULL,
  `Email` varchar(150) DEFAULT NULL,
  `first_name` varchar(100) DEFAULT NULL,
  `middle_name` varchar(100) DEFAULT NULL,
  `last_name` varchar(100) DEFAULT NULL,
  `Profile_Image` varchar(255) DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `phone_number` varchar(20) DEFAULT NULL,
  `specialization_type_ID` int(11) DEFAULT NULL,
  `sss_account_number` varchar(100) DEFAULT NULL,
  `pagibig_account_number` varchar(100) DEFAULT NULL,
  `philhealth_account_number` varchar(100) DEFAULT NULL,
  `Created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `user`
--

INSERT INTO `user` (`User_id`, `Username`, `Password`, `Password_changed_at`, `Failed_login_attempts`, `Locked_until`, `Force_password_reset`, `Role_id`, `Employment_status_id`, `Email`, `first_name`, `middle_name`, `last_name`, `Profile_Image`, `date_of_birth`, `phone_number`, `specialization_type_ID`, `sss_account_number`, `pagibig_account_number`, `philhealth_account_number`, `Created_at`, `updated_at`) VALUES
(1, 'admin', '$2y$10$sPF40Xh86GN9Ic6XJlYeGeXxzxQclnonkd9Wl.V3IxhIKZH7vJW36', '2026-05-13 01:18:12', 0, NULL, 0, 1, 3, 'admin@gmail.com', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-02-14 01:18:12', '2026-05-29 05:32:42'),
(23, 'nacaya.michael123@gmail.com', '$2y$10$aQqOuRqql3CyuYtu9nj/5eSh36.v/twPKuDu3BioxGuXYd1WdfPT.', '2026-07-15 21:25:13', 0, NULL, 0, 4, NULL, 'nacaya.michael123@gmail.com', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-03-20 13:25:13', '2026-07-27 09:50:53'),
(24, 'michaelnacaya86@gmail.com', '$2y$10$fRq2oDys7T/vTqkmtP260.Qs.4KOVEMvgGkVqJ/VBgf.EHkO013za', '2026-05-08 22:22:53', 0, NULL, 0, 4, NULL, 'michaelnacaya86@gmail.com', NULL, NULL, NULL, 'uploads/profile_images/client_11_profile_f6711703e38fb0a1_itachi-uchiha-itachi.gif', NULL, NULL, NULL, NULL, NULL, NULL, '2026-03-20 14:22:53', '2026-07-28 10:42:37'),
(25, 'elaine.santos@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-21 08:10:00', 0, NULL, 0, 4, NULL, 'elaine.santos@example.com', 'Elaine', 'M.', 'Santos', NULL, '1994-05-12', '09170000001', NULL, NULL, NULL, NULL, '2026-03-21 08:10:00', '2026-03-21 08:10:00'),
(26, 'jose.castro@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-21 08:25:00', 0, NULL, 0, 4, NULL, 'jose.castro@example.com', 'Jose', 'P.', 'Castro', NULL, '1990-09-21', '09170000002', NULL, NULL, NULL, NULL, '2026-03-21 08:25:00', '2026-03-21 08:25:00'),
(27, 'maria.reyes@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-21 08:40:00', 0, NULL, 0, 4, NULL, 'maria.reyes@example.com', 'Maria', 'L.', 'Reyes', NULL, '1996-02-14', '09170000003', NULL, NULL, NULL, NULL, '2026-03-21 08:40:00', '2026-03-21 08:40:00'),
(28, 'paolo.delacruz@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-21 08:55:00', 0, NULL, 0, 4, NULL, 'paolo.delacruz@example.com', 'Paolo', 'D.', 'Dela Cruz', NULL, '1989-11-30', '09170000004', NULL, NULL, NULL, NULL, '2026-03-21 08:55:00', '2026-03-21 08:55:00'),
(29, 'andrea.flores@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-22 09:10:00', 0, NULL, 0, 4, NULL, 'andrea.flores@example.com', 'Andrea', 'S.', 'Flores', NULL, '1993-07-08', '09170000005', NULL, NULL, NULL, NULL, '2026-03-22 09:10:00', '2026-03-22 09:10:00'),
(30, 'miguel.ramos@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-22 09:25:00', 0, NULL, 0, 4, NULL, 'miguel.ramos@example.com', 'Miguel', 'A.', 'Ramos', NULL, '1988-03-17', '09170000006', NULL, NULL, NULL, NULL, '2026-03-22 09:25:00', '2026-03-22 09:25:00'),
(31, 'sofia.mendoza@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-22 09:40:00', 0, NULL, 0, 4, NULL, 'sofia.mendoza@example.com', 'Sofia', 'C.', 'Mendoza', NULL, '1995-12-03', '09170000007', NULL, NULL, NULL, NULL, '2026-03-22 09:40:00', '2026-03-22 09:40:00'),
(32, 'daniel.garcia@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-23 09:55:00', 0, NULL, 0, 4, NULL, 'daniel.garcia@example.com', 'Daniel', 'T.', 'Garcia', NULL, '1991-06-26', '09170000008', NULL, NULL, NULL, NULL, '2026-03-23 09:55:00', '2026-03-23 09:55:00'),
(33, 'camille.torres@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-23 10:10:00', 0, NULL, 0, 4, NULL, 'camille.torres@example.com', 'Camille', 'R.', 'Torres', NULL, '1997-01-19', '09170000009', NULL, NULL, NULL, NULL, '2026-03-23 10:10:00', '2026-03-23 10:10:00'),
(34, 'adrian.navarro@example.com', 'ba6b9cf408a3bc5568cc18317077a3d5fc81849c1b84128180240ab9680d0dd7', '2026-03-23 10:25:00', 0, NULL, 0, 4, NULL, 'adrian.navarro@example.com', 'Adrian', 'V.', 'Navarro', NULL, '1987-10-11', '09170000010', NULL, NULL, NULL, NULL, '2026-03-23 10:25:00', '2026-03-23 10:25:00'),
(35, 'dong', '$2y$10$aGPL1eUp8Qa8zt0mEnzuvOafz5bg3/BOue8yrMCpGu1NXhE0VY8bW', '2026-07-16 06:49:07', 0, NULL, 0, 2, 3, 'wintaxpaasa@gmail.com', 'Domingo', 'E.', 'Ancog', NULL, '2004-02-01', '09354786152', 4, NULL, '1234567890', NULL, '2026-04-24 22:49:07', '2026-07-27 09:53:34'),
(36, 'roberth', '$2y$10$gXgVnMgqOurf5iYkoF7yjOATOjBjxHWgMOw3FxpJ5XFc7oN83.1oi', '2026-07-16 06:49:50', 0, NULL, 0, 3, NULL, 'roberth@gmail.com', 'Roberth', NULL, 'Namoc', NULL, '2004-02-22', NULL, 2, NULL, '1234567890', NULL, '2026-04-24 22:49:50', '2026-07-27 09:51:22'),
(37, 'shahanie', '$2y$10$f2toYHW2Qhj7gF7VYBlqq.jDXAEA/4BuEkynG2M5eteZrkFnxfYaO', '2026-07-09 13:22:11', 0, NULL, 1, 3, NULL, 'michaelnacaya2@gmail.com', 'Shahanie', 'Y.', 'Nanale', NULL, '2004-06-09', '+639354786152', 1, '23213213', NULL, NULL, '2026-07-09 05:22:11', '2026-07-09 05:22:11'),
(38, 'francis', '$2y$10$oJGSRTA40Koemz9qZk4zU.924DuokL/Jv03eKCMcZ1uAOOHeKNiuy', '2026-07-09 13:23:44', 0, NULL, 1, 3, NULL, 'nacayamjay@gmail.com', 'Francis', 'G.', 'Alaba', NULL, '2005-06-16', '+639354786152', 3, NULL, '1234567890', NULL, '2026-07-09 05:23:44', '2026-07-09 05:23:44');

-- --------------------------------------------------------

--
-- Table structure for table `user_specialization`
--

CREATE TABLE `user_specialization` (
  `user_specialization_ID` int(11) NOT NULL,
  `User_id` int(11) NOT NULL,
  `specialization_type_ID` int(11) NOT NULL,
  `assigned_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='Normalized multi-specialization mapping. Replaces JSON blob in settings(user_specialization_assignments). Migrate data here when ready.';

--
-- Dumping data for table `user_specialization`
--

INSERT INTO `user_specialization` (`user_specialization_ID`, `User_id`, `specialization_type_ID`, `assigned_at`) VALUES
(1, 36, 2, '2026-04-30 22:57:43'),
(2, 35, 4, '2026-04-30 22:57:43'),
(4, 37, 1, '2026-07-09 05:22:11'),
(5, 38, 3, '2026-07-09 05:23:44');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `announcements`
--
ALTER TABLE `announcements`
  ADD PRIMARY KEY (`announcement_ID`),
  ADD KEY `created_by` (`created_by`),
  ADD KEY `idx_announcements_dates` (`start_date`,`end_date`);

--
-- Indexes for table `appointment`
--
ALTER TABLE `appointment`
  ADD PRIMARY KEY (`Appointment_ID`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `Services_type_Id` (`Services_type_Id`),
  ADD KEY `Status_ID` (`Status_ID`),
  ADD KEY `action_by` (`action_by`),
  ADD KEY `idx_appointment_date_status` (`Date`,`Status_ID`),
  ADD KEY `idx_appointment_client_date` (`Client_ID`,`Date`);

--
-- Indexes for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD PRIMARY KEY (`audit_logs_ID`),
  ADD KEY `idx_audit_logs_user_created` (`user_id`,`created_at`),
  ADD KEY `idx_audit_logs_action` (`action`);

--
-- Indexes for table `bundle_tasks`
--
ALTER TABLE `bundle_tasks`
  ADD PRIMARY KEY (`Bundle_Tasks_ID`),
  ADD UNIQUE KEY `uniq_bundle_task_service_step` (`Services_type_Id`,`Step_Number`),
  ADD KEY `idx_bundle_tasks_service_step` (`Services_type_Id`,`Step_Number`);

--
-- Indexes for table `business`
--
ALTER TABLE `business`
  ADD PRIMARY KEY (`Business_id`),
  ADD UNIQUE KEY `uniq_business_tin` (`TIN_number`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `Business_type_ID` (`Business_type_ID`),
  ADD KEY `Status_id` (`Status_id`),
  ADD KEY `idx_business_location` (`Province`,`Municipality`),
  ADD KEY `idx_business_client_latest` (`Client_ID`,`Business_id`),
  ADD KEY `idx_business_status_added` (`Status_id`,`Date_added`);

--
-- Indexes for table `business_type`
--
ALTER TABLE `business_type`
  ADD PRIMARY KEY (`Business_type_ID`),
  ADD UNIQUE KEY `uniq_business_type_name` (`Business_name`);

--
-- Indexes for table `certificates`
--
ALTER TABLE `certificates`
  ADD PRIMARY KEY (`certificates_ID`),
  ADD UNIQUE KEY `certificate_id` (`certificate_id`),
  ADD UNIQUE KEY `uniq_certificates_client_service` (`Client_services_ID`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `Services_type_Id` (`Services_type_Id`),
  ADD KEY `Edit_certificate_ID` (`Edit_certificate_ID`),
  ADD KEY `idx_certificates_delivery` (`delivery_status`,`delivered_at`),
  ADD KEY `idx_certificates_client_service_delivery` (`Client_ID`,`Client_services_ID`,`delivery_status`);

--
-- Indexes for table `civil_status_type`
--
ALTER TABLE `civil_status_type`
  ADD PRIMARY KEY (`civil_status_type_ID`),
  ADD UNIQUE KEY `uniq_civil_status_name` (`civil_status_type_name`);

--
-- Indexes for table `client`
--
ALTER TABLE `client`
  ADD PRIMARY KEY (`Client_ID`),
  ADD UNIQUE KEY `uniq_client_tin` (`Tin_no`),
  ADD KEY `civil_status_type_ID` (`civil_status_type_ID`),
  ADD KEY `Status_id` (`Status_id`),
  ADD KEY `User_id` (`User_id`),
  ADD KEY `action_by` (`action_by`),
  ADD KEY `idx_client_registered_status` (`Registered_at`,`Status_id`,`Client_ID`),
  ADD KEY `idx_client_status_registered` (`Status_id`,`Registered_at`);

--
-- Indexes for table `client_reports`
--
ALTER TABLE `client_reports`
  ADD PRIMARY KEY (`Client_report_ID`),
  ADD KEY `client_reports_client_idx` (`Client_ID`),
  ADD KEY `client_reports_uploaded_idx` (`uploaded_at`),
  ADD KEY `client_reports_uploaded_by_idx` (`uploaded_by`);

--
-- Indexes for table `client_services`
--
ALTER TABLE `client_services`
  ADD PRIMARY KEY (`Client_services_ID`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `Services_type_Id` (`Services_type_Id`),
  ADD KEY `created_by` (`created_by`),
  ADD KEY `User_ID` (`User_ID`),
  ADD KEY `Status_ID` (`Status_ID`),
  ADD KEY `idx_client_services_client_status` (`Client_ID`,`Status_ID`),
  ADD KEY `idx_client_services_status_user` (`Status_ID`,`User_ID`,`Client_services_ID`),
  ADD KEY `idx_client_services_user_status` (`User_ID`,`Status_ID`),
  ADD KEY `idx_client_services_user_service` (`User_ID`,`Services_type_Id`,`Client_services_ID`),
  ADD KEY `idx_client_services_service_user` (`Services_type_Id`,`User_ID`,`Client_services_ID`),
  ADD KEY `idx_client_services_date` (`Date`,`Client_services_ID`);

--
-- Indexes for table `consultation`
--
ALTER TABLE `consultation`
  ADD PRIMARY KEY (`Consultation_ID`),
  ADD KEY `Status_ID` (`Status_ID`),
  ADD KEY `Services_type_Id` (`Services_type_Id`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `action_by` (`action_by`),
  ADD KEY `idx_consultation_client_date` (`Client_ID`,`Date`,`Consultation_ID`),
  ADD KEY `idx_consultation_status_date` (`Status_ID`,`Date`);

--
-- Indexes for table `documents`
--
ALTER TABLE `documents`
  ADD PRIMARY KEY (`Documents_ID`),
  ADD KEY `appointment_id` (`appointment_id`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `Document_type_ID` (`Document_type_ID`),
  ADD KEY `Status_id` (`Status_id`),
  ADD KEY `idx_documents_expiration` (`expiration_date`,`Status_id`),
  ADD KEY `idx_documents_client_type` (`Client_ID`,`Document_type_ID`),
  ADD KEY `idx_documents_client_uploaded` (`Client_ID`,`uploaded_at`,`Documents_ID`),
  ADD KEY `idx_documents_appointment_latest` (`appointment_id`,`Documents_ID`);

--
-- Indexes for table `document_type`
--
ALTER TABLE `document_type`
  ADD PRIMARY KEY (`Document_type_ID`),
  ADD UNIQUE KEY `uniq_document_type_name` (`Document_name`);

--
-- Indexes for table `edit_certificate`
--
ALTER TABLE `edit_certificate`
  ADD PRIMARY KEY (`Edit_certificate_ID`),
  ADD UNIQUE KEY `template_id` (`template_id`),
  ADD KEY `Services_type_Id` (`Services_type_Id`),
  ADD KEY `User_id` (`User_id`),
  ADD KEY `idx_edit_certificate_service_selected` (`Services_type_Id`,`is_selected`);

--
-- Indexes for table `messages`
--
ALTER TABLE `messages`
  ADD PRIMARY KEY (`Message_ID`),
  ADD KEY `idx_messages_sender_id` (`sender_id`),
  ADD KEY `idx_messages_receiver_id` (`receiver_id`),
  ADD KEY `idx_messages_conversation` (`sender_id`,`receiver_id`,`created_at`),
  ADD KEY `idx_messages_receiver_read` (`receiver_id`,`is_read`),
  ADD KEY `idx_messages_receiver_sender_read` (`receiver_id`,`sender_id`,`is_read`),
  ADD KEY `idx_messages_sender_receiver_message` (`sender_id`,`receiver_id`,`Message_ID`),
  ADD KEY `idx_messages_receiver_sender_message` (`receiver_id`,`sender_id`,`Message_ID`);

--
-- Indexes for table `notifications`
--
ALTER TABLE `notifications`
  ADD PRIMARY KEY (`notifications_ID`),
  ADD KEY `idx_notifications_user_id` (`user_id`),
  ADD KEY `idx_notifications_sender_id` (`sender_id`),
  ADD KEY `idx_notifications_user_read` (`user_id`,`is_read`),
  ADD KEY `idx_notifications_user_created` (`user_id`,`created_at`,`notifications_ID`),
  ADD KEY `idx_notifications_user_unread_created` (`user_id`,`is_read`,`created_at`);

--
-- Indexes for table `password_reset_throttle`
--
ALTER TABLE `password_reset_throttle`
  ADD PRIMARY KEY (`Password_reset_throttle_ID`),
  ADD UNIQUE KEY `password_reset_throttle_email_idx` (`email_hash`),
  ADD KEY `password_reset_throttle_updated_idx` (`updated_at`);

--
-- Indexes for table `payment`
--
ALTER TABLE `payment`
  ADD PRIMARY KEY (`payment_ID`),
  ADD KEY `Client_ID` (`Client_ID`),
  ADD KEY `appointment_ID` (`appointment_ID`),
  ADD KEY `payment_type_ID` (`payment_type_ID`),
  ADD KEY `Status_ID` (`Status_ID`),
  ADD KEY `action_by` (`action_by`),
  ADD KEY `idx_payment_status` (`Status_ID`),
  ADD KEY `idx_payment_client_date` (`Client_ID`,`Date`,`payment_ID`),
  ADD KEY `idx_payment_appointment_latest` (`appointment_ID`,`payment_ID`),
  ADD KEY `idx_payment_status_date` (`Status_ID`,`Date`);

--
-- Indexes for table `payment_type`
--
ALTER TABLE `payment_type`
  ADD PRIMARY KEY (`payment_type_ID`);

--
-- Indexes for table `permissions`
--
ALTER TABLE `permissions`
  ADD PRIMARY KEY (`permission_id`),
  ADD UNIQUE KEY `permission_name` (`permission_name`),
  ADD UNIQUE KEY `uniq_module_action` (`module_key`,`action_key`),
  ADD KEY `User_ID` (`User_ID`),
  ADD KEY `idx_permissions_user_id` (`User_ID`);

--
-- Indexes for table `role`
--
ALTER TABLE `role`
  ADD PRIMARY KEY (`Role_id`),
  ADD UNIQUE KEY `uniq_role_name` (`Role_name`),
  ADD KEY `Permission_page_status_id` (`Permission_page_status_id`);

--
-- Indexes for table `role_permissions`
--
ALTER TABLE `role_permissions`
  ADD PRIMARY KEY (`role_permissions_ID`),
  ADD UNIQUE KEY `uniq_role_permission` (`Role_id`,`permission_id`),
  ADD KEY `permission_id` (`permission_id`),
  ADD KEY `idx_role_permissions_role_allowed` (`Role_id`,`is_allowed`);

--
-- Indexes for table `services_type`
--
ALTER TABLE `services_type`
  ADD PRIMARY KEY (`Services_type_Id`);

--
-- Indexes for table `settings`
--
ALTER TABLE `settings`
  ADD PRIMARY KEY (`Settings_ID`),
  ADD UNIQUE KEY `setting_key` (`setting_key`);

--
-- Indexes for table `specialization_type`
--
ALTER TABLE `specialization_type`
  ADD PRIMARY KEY (`specialization_type_ID`),
  ADD UNIQUE KEY `uniq_specialization_name` (`Name`);

--
-- Indexes for table `status`
--
ALTER TABLE `status`
  ADD PRIMARY KEY (`Status_id`),
  ADD UNIQUE KEY `uniq_status_group_name` (`Status_group`,`Status_name`);

--
-- Indexes for table `user`
--
ALTER TABLE `user`
  ADD PRIMARY KEY (`User_id`),
  ADD UNIQUE KEY `uniq_user_username` (`Username`),
  ADD UNIQUE KEY `uniq_user_email` (`Email`),
  ADD KEY `Role_id` (`Role_id`),
  ADD KEY `specialization_type_ID` (`specialization_type_ID`),
  ADD KEY `user_ibfk_employment_status` (`Employment_status_id`),
  ADD KEY `idx_user_role_status` (`Role_id`,`Employment_status_id`),
  ADD KEY `idx_user_updated` (`updated_at`),
  ADD KEY `idx_user_created` (`Created_at`);

--
-- Indexes for table `user_specialization`
--
ALTER TABLE `user_specialization`
  ADD PRIMARY KEY (`user_specialization_ID`),
  ADD UNIQUE KEY `uniq_user_specialization` (`User_id`,`specialization_type_ID`),
  ADD KEY `idx_user_spec_user` (`User_id`),
  ADD KEY `idx_user_spec_type` (`specialization_type_ID`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `announcements`
--
ALTER TABLE `announcements`
  MODIFY `announcement_ID` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `appointment`
--
ALTER TABLE `appointment`
  MODIFY `Appointment_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `audit_logs`
--
ALTER TABLE `audit_logs`
  MODIFY `audit_logs_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=209;

--
-- AUTO_INCREMENT for table `bundle_tasks`
--
ALTER TABLE `bundle_tasks`
  MODIFY `Bundle_Tasks_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=20;

--
-- AUTO_INCREMENT for table `business`
--
ALTER TABLE `business`
  MODIFY `Business_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=23;

--
-- AUTO_INCREMENT for table `business_type`
--
ALTER TABLE `business_type`
  MODIFY `Business_type_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `certificates`
--
ALTER TABLE `certificates`
  MODIFY `certificates_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `civil_status_type`
--
ALTER TABLE `civil_status_type`
  MODIFY `civil_status_type_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- AUTO_INCREMENT for table `client`
--
ALTER TABLE `client`
  MODIFY `Client_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=22;

--
-- AUTO_INCREMENT for table `client_reports`
--
ALTER TABLE `client_reports`
  MODIFY `Client_report_ID` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `client_services`
--
ALTER TABLE `client_services`
  MODIFY `Client_services_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=15;

--
-- AUTO_INCREMENT for table `consultation`
--
ALTER TABLE `consultation`
  MODIFY `Consultation_ID` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `documents`
--
ALTER TABLE `documents`
  MODIFY `Documents_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=18;

--
-- AUTO_INCREMENT for table `document_type`
--
ALTER TABLE `document_type`
  MODIFY `Document_type_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=11;

--
-- AUTO_INCREMENT for table `edit_certificate`
--
ALTER TABLE `edit_certificate`
  MODIFY `Edit_certificate_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT for table `messages`
--
ALTER TABLE `messages`
  MODIFY `Message_ID` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `notifications`
--
ALTER TABLE `notifications`
  MODIFY `notifications_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=95;

--
-- AUTO_INCREMENT for table `password_reset_throttle`
--
ALTER TABLE `password_reset_throttle`
  MODIFY `Password_reset_throttle_ID` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `payment`
--
ALTER TABLE `payment`
  MODIFY `payment_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `payment_type`
--
ALTER TABLE `payment_type`
  MODIFY `payment_type_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `permissions`
--
ALTER TABLE `permissions`
  MODIFY `permission_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=122;

--
-- AUTO_INCREMENT for table `role`
--
ALTER TABLE `role`
  MODIFY `Role_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `role_permissions`
--
ALTER TABLE `role_permissions`
  MODIFY `role_permissions_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=481;

--
-- AUTO_INCREMENT for table `services_type`
--
ALTER TABLE `services_type`
  MODIFY `Services_type_Id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `settings`
--
ALTER TABLE `settings`
  MODIFY `Settings_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7816;

--
-- AUTO_INCREMENT for table `specialization_type`
--
ALTER TABLE `specialization_type`
  MODIFY `specialization_type_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `status`
--
ALTER TABLE `status`
  MODIFY `Status_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=62770;

--
-- AUTO_INCREMENT for table `user`
--
ALTER TABLE `user`
  MODIFY `User_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=39;

--
-- AUTO_INCREMENT for table `user_specialization`
--
ALTER TABLE `user_specialization`
  MODIFY `user_specialization_ID` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `announcements`
--
ALTER TABLE `announcements`
  ADD CONSTRAINT `announcements_ibfk_1` FOREIGN KEY (`created_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `appointment`
--
ALTER TABLE `appointment`
  ADD CONSTRAINT `appointment_ibfk_1` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `appointment_ibfk_2` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `appointment_ibfk_3` FOREIGN KEY (`Status_ID`) REFERENCES `status` (`Status_id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `appointment_ibfk_4` FOREIGN KEY (`action_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD CONSTRAINT `audit_logs_ibfk_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `bundle_tasks`
--
ALTER TABLE `bundle_tasks`
  ADD CONSTRAINT `bundle_tasks_ibfk_service` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Constraints for table `business`
--
ALTER TABLE `business`
  ADD CONSTRAINT `business_ibfk_1` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `business_ibfk_2` FOREIGN KEY (`Business_type_ID`) REFERENCES `business_type` (`Business_type_ID`) ON UPDATE CASCADE,
  ADD CONSTRAINT `business_ibfk_3` FOREIGN KEY (`Status_id`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `certificates`
--
ALTER TABLE `certificates`
  ADD CONSTRAINT `certificates_ibfk_1` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `certificates_ibfk_2` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `certificates_ibfk_3` FOREIGN KEY (`Client_services_ID`) REFERENCES `client_services` (`Client_services_ID`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `certificates_ibfk_4` FOREIGN KEY (`Edit_certificate_ID`) REFERENCES `edit_certificate` (`Edit_certificate_ID`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `client`
--
ALTER TABLE `client`
  ADD CONSTRAINT `client_ibfk_1` FOREIGN KEY (`Status_id`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_ibfk_2` FOREIGN KEY (`civil_status_type_ID`) REFERENCES `civil_status_type` (`civil_status_type_ID`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_ibfk_3` FOREIGN KEY (`User_id`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_ibfk_4` FOREIGN KEY (`action_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `client_reports`
--
ALTER TABLE `client_reports`
  ADD CONSTRAINT `client_reports_client_fk` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `client_reports_uploaded_by_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `client_services`
--
ALTER TABLE `client_services`
  ADD CONSTRAINT `client_services_ibfk_1` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_services_ibfk_2` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_services_ibfk_3` FOREIGN KEY (`User_ID`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_services_ibfk_4` FOREIGN KEY (`Status_ID`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `client_services_ibfk_5` FOREIGN KEY (`created_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `consultation`
--
ALTER TABLE `consultation`
  ADD CONSTRAINT `consultation_ibfk_1` FOREIGN KEY (`Status_ID`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `consultation_ibfk_2` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `consultation_ibfk_3` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `consultation_ibfk_4` FOREIGN KEY (`action_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `documents`
--
ALTER TABLE `documents`
  ADD CONSTRAINT `documents_ibfk_1` FOREIGN KEY (`appointment_id`) REFERENCES `appointment` (`Appointment_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `documents_ibfk_2` FOREIGN KEY (`Document_type_ID`) REFERENCES `document_type` (`Document_type_ID`) ON UPDATE CASCADE,
  ADD CONSTRAINT `documents_ibfk_3` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `documents_ibfk_4` FOREIGN KEY (`Status_id`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `edit_certificate`
--
ALTER TABLE `edit_certificate`
  ADD CONSTRAINT `edit_certificate_ibfk_1` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `edit_certificate_ibfk_service` FOREIGN KEY (`Services_type_Id`) REFERENCES `services_type` (`Services_type_Id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `edit_certificate_ibfk_user` FOREIGN KEY (`User_id`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `messages`
--
ALTER TABLE `messages`
  ADD CONSTRAINT `messages_receiver_user_fk` FOREIGN KEY (`receiver_id`) REFERENCES `user` (`User_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `messages_sender_user_fk` FOREIGN KEY (`sender_id`) REFERENCES `user` (`User_id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Constraints for table `notifications`
--
ALTER TABLE `notifications`
  ADD CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `user` (`User_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `notifications_ibfk_2` FOREIGN KEY (`sender_id`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `payment`
--
ALTER TABLE `payment`
  ADD CONSTRAINT `payment_ibfk_1` FOREIGN KEY (`Client_ID`) REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `payment_ibfk_2` FOREIGN KEY (`appointment_ID`) REFERENCES `appointment` (`Appointment_ID`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `payment_ibfk_3` FOREIGN KEY (`payment_type_ID`) REFERENCES `payment_type` (`payment_type_ID`) ON UPDATE CASCADE,
  ADD CONSTRAINT `payment_ibfk_4` FOREIGN KEY (`Status_ID`) REFERENCES `status` (`Status_id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `payment_ibfk_5` FOREIGN KEY (`action_by`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `permissions`
--
ALTER TABLE `permissions`
  ADD CONSTRAINT `permissions_ibfk_1` FOREIGN KEY (`User_ID`) REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `role`
--
ALTER TABLE `role`
  ADD CONSTRAINT `role_ibfk_1` FOREIGN KEY (`Permission_page_status_id`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `role_permissions`
--
ALTER TABLE `role_permissions`
  ADD CONSTRAINT `role_permissions_ibfk_1` FOREIGN KEY (`Role_id`) REFERENCES `role` (`Role_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `role_permissions_ibfk_2` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`permission_id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Constraints for table `user`
--
ALTER TABLE `user`
  ADD CONSTRAINT `user_ibfk_1` FOREIGN KEY (`Role_id`) REFERENCES `role` (`Role_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `user_ibfk_3` FOREIGN KEY (`specialization_type_ID`) REFERENCES `specialization_type` (`specialization_type_ID`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `user_ibfk_employment_status` FOREIGN KEY (`Employment_status_id`) REFERENCES `status` (`Status_id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `user_specialization`
--
ALTER TABLE `user_specialization`
  ADD CONSTRAINT `user_spec_ibfk_type` FOREIGN KEY (`specialization_type_ID`) REFERENCES `specialization_type` (`specialization_type_ID`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `user_spec_ibfk_user` FOREIGN KEY (`User_id`) REFERENCES `user` (`User_id`) ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
