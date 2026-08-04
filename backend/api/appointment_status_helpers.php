<?php
// Appointment status aliases and the processing-document catalogue, shared by
// the four appointment endpoints that each carried an identical copy.

function normalizeAppointmentStatus(string $statusInput): string {
    $value = strtolower(trim($statusInput));
    $aliases = [
        'approve' => 'approved',
        'active' => 'approved',
        'started' => 'approved',
        'in progress' => 'approved',
        'complete' => 'approved',
        'completed' => 'approved',
        'done' => 'approved',
        'reject' => 'rejected',
        'rejected' => 'rejected',
        'decline' => 'rejected',
        'declined' => 'rejected',
        'cancelled' => 'rejected',
        'canceled' => 'rejected',
        'not started' => 'pending',
    ];
    return isset($aliases[$value]) ? $aliases[$value] : $value;
}

function processingDocumentCatalog(): array {
    return [
        'business_permit' => 'Business Permit',
        'dti' => 'DTI',
        'sec' => 'SEC',
        'bir' => 'BIR',
        'philhealth' => 'PhilHealth',
        'pag_ibig' => 'Pag-IBIG',
        'sss' => 'SSS',
    ];
}

function normalizeProcessingDocumentKey(string $value): string {
    $normalized = strtolower(trim($value));
    $normalized = preg_replace('/[^a-z0-9]+/', '_', $normalized);
    $normalized = trim((string)$normalized, '_');

    if ($normalized === 'businesspermit') {
        return 'business_permit';
    }

    return $normalized;
}
