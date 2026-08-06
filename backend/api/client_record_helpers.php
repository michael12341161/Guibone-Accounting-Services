<?php
// Schema and path helpers shared by the client endpoints. getBusinessTradeColumn()
// exists because the `business` table is named Trade_name on newer schemas and
// Brand_name on older ones; the result is cached per request.

function getBusinessTradeColumn(PDO $conn): string {
    static $column = null;
    if ($column !== null) {
        return $column;
    }

    // Reads the shared schema map (connection-pdo.php) rather than running
    // SHOW COLUMNS on every request; client_list.php is polled by the sidebar.
    if (monitoring_schema_column_exists($conn, 'business', 'Trade_name')) {
        $column = 'Trade_name';
        return $column;
    }

    $column = 'Brand_name';
    return $column;
}

function normalizeStoredUploadPath(string $path): string {
    return ltrim(str_replace('\\', '/', trim($path)), '/');
}
