<?php
// Schema and path helpers shared by the client endpoints. getBusinessTradeColumn()
// exists because the `business` table is named Trade_name on newer schemas and
// Brand_name on older ones; the result is cached per request.

function getBusinessTradeColumn(PDO $conn): string {
    static $column = null;
    if ($column !== null) {
        return $column;
    }

    try {
        $check = $conn->query("SHOW COLUMNS FROM business LIKE 'Trade_name'");
        if ($check && $check->fetch(PDO::FETCH_ASSOC)) {
            $column = 'Trade_name';
            return $column;
        }
    } catch (Throwable $__) {}

    $column = 'Brand_name';
    return $column;
}

function normalizeStoredUploadPath(string $path): string {
    return ltrim(str_replace('\\', '/', trim($path)), '/');
}
