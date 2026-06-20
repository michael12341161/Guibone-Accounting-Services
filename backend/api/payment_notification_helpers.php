<?php

if (!function_exists('monitoring_payment_insert_notification')) {
    function monitoring_payment_insert_notification(
        PDO $conn,
        int $userId,
        ?int $senderId,
        string $type,
        string $message
    ): bool {
        if ($userId <= 0 || trim($message) === '') {
            return false;
        }

        monitoring_require_schema_columns(
            $conn,
            'notifications',
            ['notifications_ID', 'user_id', 'sender_id', 'type', 'message', 'is_read', 'created_at'],
            'payment notifications'
        );

        $stmt = $conn->prepare(
            'INSERT INTO notifications (user_id, sender_id, type, message, is_read)
             VALUES (:user_id, :sender_id, :type, :message, 0)'
        );
        $stmt->execute([
            ':user_id' => $userId,
            ':sender_id' => ($senderId !== null && $senderId > 0) ? $senderId : null,
            ':type' => trim($type),
            ':message' => trim($message),
        ]);

        return true;
    }
}

if (!function_exists('monitoring_payment_fetch_admin_user_ids')) {
    function monitoring_payment_fetch_admin_user_ids(PDO $conn): array
    {
        monitoring_require_schema_columns(
            $conn,
            'user',
            ['User_id', 'Role_id'],
            'payment notifications'
        );

        $stmt = $conn->prepare(
            'SELECT User_id
             FROM user
             WHERE Role_id = :role_id
             ORDER BY User_id ASC'
        );
        $stmt->execute([':role_id' => MONITORING_ROLE_ADMIN]);

        $ids = [];
        while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
            $id = isset($row['User_id']) ? (int)$row['User_id'] : 0;
            if ($id > 0) {
                $ids[$id] = true;
            }
        }

        return array_keys($ids);
    }
}

if (!function_exists('monitoring_payment_fetch_client_context')) {
    function monitoring_payment_fetch_client_context(PDO $conn, int $clientId): ?array
    {
        if ($clientId <= 0) {
            return null;
        }

        monitoring_require_schema_columns(
            $conn,
            'client',
            ['Client_ID', 'User_id', 'First_name', 'Middle_name', 'Last_name', 'Email'],
            'payment notifications'
        );

        $stmt = $conn->prepare(
            'SELECT Client_ID,
                    User_id,
                    First_name,
                    Middle_name,
                    Last_name,
                    Email
             FROM client
             WHERE Client_ID = :client_id
             LIMIT 1'
        );
        $stmt->execute([':client_id' => $clientId]);

        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        return [
            'client_id' => isset($row['Client_ID']) ? (int)$row['Client_ID'] : $clientId,
            'user_id' => isset($row['User_id']) && $row['User_id'] !== null ? (int)$row['User_id'] : null,
            'first_name' => trim((string)($row['First_name'] ?? '')),
            'middle_name' => trim((string)($row['Middle_name'] ?? '')),
            'last_name' => trim((string)($row['Last_name'] ?? '')),
            'email' => trim((string)($row['Email'] ?? '')),
        ];
    }
}

if (!function_exists('monitoring_payment_client_label')) {
    function monitoring_payment_client_label(?array $client): string
    {
        if (!is_array($client)) {
            return 'A client';
        }

        $parts = array_filter([
            trim((string)($client['first_name'] ?? '')),
            trim((string)($client['middle_name'] ?? '')),
            trim((string)($client['last_name'] ?? '')),
        ], static function (string $part): bool {
            return $part !== '';
        });

        $name = trim(implode(' ', $parts));
        if ($name !== '') {
            return $name;
        }

        $email = trim((string)($client['email'] ?? ''));
        return $email !== '' ? $email : 'A client';
    }
}

if (!function_exists('monitoring_payment_appointment_label')) {
    function monitoring_payment_appointment_label(?int $appointmentId): string
    {
        return $appointmentId !== null && $appointmentId > 0
            ? 'appointment #' . $appointmentId
            : 'a payment transaction';
    }
}

if (!function_exists('monitoring_payment_method_label')) {
    function monitoring_payment_method_label(?string $paymentMethodName): string
    {
        $paymentMethodName = trim((string)$paymentMethodName);
        return $paymentMethodName !== '' ? $paymentMethodName : 'the selected payment method';
    }
}

if (!function_exists('monitoring_payment_notify_admins_of_upload')) {
    function monitoring_payment_notify_admins_of_upload(
        PDO $conn,
        int $clientId,
        ?int $senderUserId,
        ?int $appointmentId,
        ?string $paymentMethodName
    ): int {
        try {
            $client = monitoring_payment_fetch_client_context($conn, $clientId);
            $clientLabel = monitoring_payment_client_label($client);
            $appointmentLabel = monitoring_payment_appointment_label($appointmentId);
            $methodLabel = monitoring_payment_method_label($paymentMethodName);
            $message = "{$clientLabel} uploaded a payment screenshot for {$appointmentLabel} using {$methodLabel}. Please review it in Client Payment.";

            $created = 0;
            foreach (monitoring_payment_fetch_admin_user_ids($conn) as $adminUserId) {
                if (monitoring_payment_insert_notification(
                    $conn,
                    (int)$adminUserId,
                    $senderUserId,
                    'payment_receipt_uploaded',
                    $message
                )) {
                    $created++;
                }
            }

            return $created;
        } catch (Throwable $e) {
            error_log('payment upload notification error: ' . $e->getMessage());
            return 0;
        }
    }
}

if (!function_exists('monitoring_payment_notify_client_of_approval')) {
    function monitoring_payment_notify_client_of_approval(
        PDO $conn,
        int $clientId,
        ?int $senderUserId,
        ?int $appointmentId,
        ?string $paymentMethodName
    ): bool {
        try {
            $client = monitoring_payment_fetch_client_context($conn, $clientId);
            $clientUserId = isset($client['user_id']) && $client['user_id'] !== null ? (int)$client['user_id'] : 0;
            if ($clientUserId <= 0) {
                return false;
            }

            $appointmentLabel = monitoring_payment_appointment_label($appointmentId);
            $methodLabel = monitoring_payment_method_label($paymentMethodName);
            $message = "Your payment screenshot for {$appointmentLabel} using {$methodLabel} has been approved and marked as Paid.";

            return monitoring_payment_insert_notification(
                $conn,
                $clientUserId,
                $senderUserId,
                'payment_approved',
                $message
            );
        } catch (Throwable $e) {
            error_log('payment approval notification error: ' . $e->getMessage());
            return false;
        }
    }
}

if (!function_exists('monitoring_payment_notify_client_of_rejection')) {
    function monitoring_payment_notify_client_of_rejection(
        PDO $conn,
        int $clientId,
        ?int $senderUserId,
        ?int $appointmentId,
        ?string $paymentMethodName
    ): bool {
        try {
            $client = monitoring_payment_fetch_client_context($conn, $clientId);
            $clientUserId = isset($client['user_id']) && $client['user_id'] !== null ? (int)$client['user_id'] : 0;
            if ($clientUserId <= 0) {
                return false;
            }

            $appointmentLabel = monitoring_payment_appointment_label($appointmentId);
            $methodLabel = monitoring_payment_method_label($paymentMethodName);
            $message = "Your payment screenshot for {$appointmentLabel} using {$methodLabel} was rejected. Please upload a new receipt for review.";

            return monitoring_payment_insert_notification(
                $conn,
                $clientUserId,
                $senderUserId,
                'payment_rejected',
                $message
            );
        } catch (Throwable $e) {
            error_log('payment rejection notification error: ' . $e->getMessage());
            return false;
        }
    }
}
