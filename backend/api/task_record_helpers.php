<?php
// Task lookups shared by task_create.php, task_update_status.php and
// task_list.php.

function fetchTaskAssignableUser(PDO $conn, int $userId): ?array {
    if ($userId <= 0) {
        return null;
    }

    $stmt = $conn->prepare(
        'SELECT
            u.User_id AS id,
            u.Username AS username,
            u.first_name AS first_name,
            u.middle_name AS middle_name,
            u.last_name AS last_name,
            u.Role_id AS role_id,
            r.Role_name AS role_name
         FROM user u
         LEFT JOIN role r ON r.Role_id = u.Role_id
         WHERE u.User_id = :uid
         LIMIT 1'
    );
    $stmt->execute([':uid' => $userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function extractProgress(string $description): int {
    if (preg_match('/^\s*\[Progress\]\s*(\d{1,3})\s*$/mi', $description, $m)) {
        $value = (int)$m[1];
        if ($value < 0) {
            return 0;
        }
        if ($value > 100) {
            return 100;
        }
        return $value;
    }
    return 0;
}
