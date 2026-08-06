<?php
// Resolves which column on `consultation` records the acting user. Older
// schemas use User_ID, newer ones action_by. All four scheduling endpoints
// carried an identical copy of this probe.

function resolveConsultationActionColumn(PDO $conn): ?string {
    // Reads the shared schema map (connection-pdo.php) instead of probing
    // information_schema per candidate on every request.
    foreach (['action_by', 'User_ID'] as $column) {
        if (monitoring_schema_column_exists($conn, 'consultation', $column)) {
            return $column;
        }
    }

    return null;
}
