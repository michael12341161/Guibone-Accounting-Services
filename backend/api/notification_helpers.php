<?php
// In-app notification insert, shared by client_create.php and task_create.php.

function insertNotification(PDO $conn, int $userId, ?int $senderId, string $type, string $message): void {
    if ($userId <= 0 || trim($message) === '') {
        return;
    }

    $stmt = $conn->prepare(
        'INSERT INTO notifications (user_id, sender_id, type, message, is_read)
         VALUES (:uid, :sid, :type, :message, 0)'
    );
    $stmt->execute([
        ':uid' => $userId,
        ':sid' => ($senderId && $senderId > 0) ? $senderId : null,
        ':type' => $type,
        ':message' => $message,
    ]);
}
