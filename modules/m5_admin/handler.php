<?php
declare(strict_types=1);

/**
 * ITCS333 Project starter — m5_admin handler.
 * Implements /api/admin/products (POST, PUT, DELETE) and /api/admin/reports/sales (GET).
 * Uses $GLOBALS['__route'], db() from src/db.php, and helpers from src/http.php.
 */

$method = strtoupper(http_method());
$cleanRest = trim((string) ($GLOBALS['__route']['rest'] ?? ''), '/');
$cleanRest = preg_replace('#^(?:api/)?admin/#', '', $cleanRest) ?? $cleanRest;
$parts = $cleanRest === '' ? [] : explode('/', $cleanRest);

// 1. Verify authenticated admin user (is_admin = 1); non-admin or guest gets 403.
$adminId = admin_current_user_id();
if ($adminId === null) {
    send_error(403, 'FORBIDDEN');
}

$pdo = db();

// 2. Route requests cleanly regardless of whether $parts starts with 'products' or 'admin/products'.
$isProductsRoot = ($parts === ['products']) || (count($parts) === 2 && $parts[0] === 'admin' && $parts[1] === 'products');
$isProductItem  = (count($parts) === 2 && $parts[0] === 'products')
    || (count($parts) === 3 && $parts[0] === 'admin' && $parts[1] === 'products');
$isSalesReport  = ($parts === ['reports', 'sales'])
    || (count($parts) === 3 && $parts[0] === 'admin' && $parts[1] === 'reports' && $parts[2] === 'sales');

if ($isProductsRoot && $method === 'POST') {
    admin_create_product($pdo, $adminId);
}

if ($isProductItem && ($method === 'PUT' || $method === 'PATCH')) {
    $rawId = $parts[count($parts) - 1] ?? null;
    $id = param_id(is_string($rawId) ? $rawId : null);
    if ($id === null) {
        send_error(404, 'NOT_FOUND');
    }
    admin_update_product($pdo, $adminId, $id);
}

if ($isProductItem && $method === 'DELETE') {
    $rawId = $parts[count($parts) - 1] ?? null;
    $id = param_id(is_string($rawId) ? $rawId : null);
    if ($id === null) {
        send_error(404, 'NOT_FOUND');
    }
    admin_delete_product($pdo, $adminId, $id);
}

if ($isSalesReport && $method === 'GET') {
    admin_sales_report($pdo);
}

send_error(404, 'NOT_FOUND');

/**
 * Get the current logged-in admin user's ID, or null if unauthorized / not admin.
 */
function admin_current_user_id(): ?int
{
    $userId = null;

    if (isset($_SESSION['user_id']) && is_numeric($_SESSION['user_id'])) {
        $userId = (int) $_SESSION['user_id'];
    } elseif (
        isset($_SESSION['user']) &&
        is_array($_SESSION['user']) &&
        isset($_SESSION['user']['id']) &&
        is_numeric($_SESSION['user']['id'])
    ) {
        $userId = (int) $_SESSION['user']['id'];
    }

    if ($userId === null || $userId <= 0) {
        return null;
    }

    $stmt = db()->prepare('SELECT id, is_admin FROM users WHERE id = :id');
    $stmt->execute([':id' => $userId]);
    $user = $stmt->fetch();

    if (!$user || (int) $user['is_admin'] !== 1) {
        return null;
    }

    return (int) $user['id'];
}

/**
 * Log an admin action into admin_log using portable SQL and prepared statements.
 */
function admin_log_action(PDO $pdo, int $adminId, string $action): void
{
    db_insert_and_get_id($pdo, 'admin_log', [
        'admin_id'   => $adminId,
        'action'     => $action,
        'created_at' => gmdate('c'),
    ]);
}

/**
 * Check whether a value represents a strict integer without floats, booleans, or decimals.
 */
function admin_parse_strict_int(mixed $value): ?int
{
    if (is_bool($value) || $value === null) {
        return null;
    }

    if (is_int($value)) {
        return $value;
    }

    if (is_string($value)) {
        $trimmed = trim($value);
        if ($trimmed !== '' && preg_match('/^-?\d+$/', $trimmed) === 1) {
            return (int) $trimmed;
        }
    }

    return null;
}

/**
 * Validate product input fields and return validation errors array if invalid.
 */
function admin_validate_product_input(PDO $pdo, array $data): array
{
    $fields = [];

    $categoryIdInt = admin_parse_strict_int($data['category_id'] ?? null);
    $nameRaw = isset($data['name']) && is_string($data['name']) ? trim($data['name']) : '';
    $priceRaw = $data['price'] ?? null;
    $stockInt = admin_parse_strict_int($data['stock'] ?? null);

    if ($categoryIdInt === null || $categoryIdInt <= 0) {
        $fields['category_id'] = 'valid integer category_id is required';
    } else {
        $catStmt = $pdo->prepare('SELECT id FROM categories WHERE id = :id');
        $catStmt->execute([':id' => $categoryIdInt]);
        if (!$catStmt->fetch()) {
            $fields['category_id'] = 'category not found';
        }
    }

    if ($nameRaw === '') {
        $fields['name'] = 'required';
    }

    if (is_bool($priceRaw) || $priceRaw === null || !is_numeric($priceRaw) || (float) $priceRaw < 0) {
        $fields['price'] = 'valid price is required';
    }

    if ($stockInt === null || $stockInt < 0) {
        $fields['stock'] = 'valid non-negative integer stock is required';
    }

    return $fields;
}

/**
 * POST /api/admin/products
 * Create a new product and return 201 with the created product object.
 */
function admin_create_product(PDO $pdo, int $adminId): void
{
    $data = json_body();
    $fields = admin_validate_product_input($pdo, $data);

    if (!empty($fields)) {
        send_error(422, 'VALIDATION', ['fields' => $fields]);
    }

    $categoryId = (int) admin_parse_strict_int($data['category_id']);
    $name = trim((string) $data['name']);
    $price = (float) $data['price'];
    $stock = (int) admin_parse_strict_int($data['stock']);

    $newId = db_insert_and_get_id($pdo, 'products', [
        'category_id' => $categoryId,
        'name'        => $name,
        'price'       => $price,
        'stock'       => $stock,
    ]);

    admin_log_action($pdo, $adminId, 'CREATE_PRODUCT #' . $newId . ' (' . $name . ')');

    send_json(201, [
        'id'          => $newId,
        'category_id' => $categoryId,
        'name'        => $name,
        'price'       => $price,
        'stock'       => $stock,
    ]);
}

/**
 * PUT /api/admin/products/{id}
 * Update an existing product and return 200, or 404 if not found.
 */
function admin_update_product(PDO $pdo, int $adminId, int $id): void
{
    $findStmt = $pdo->prepare('SELECT id, category_id, name, price, stock FROM products WHERE id = :id');
    $findStmt->execute([':id' => $id]);
    $existing = $findStmt->fetch();

    if (!$existing) {
        send_error(404, 'NOT_FOUND');
    }

    $data = json_body();
    $merged = [
        'category_id' => array_key_exists('category_id', $data) ? $data['category_id'] : $existing['category_id'],
        'name'        => array_key_exists('name', $data) ? $data['name'] : $existing['name'],
        'price'       => array_key_exists('price', $data) ? $data['price'] : $existing['price'],
        'stock'       => array_key_exists('stock', $data) ? $data['stock'] : $existing['stock'],
    ];

    $fields = admin_validate_product_input($pdo, $merged);
    if (!empty($fields)) {
        send_error(422, 'VALIDATION', ['fields' => $fields]);
    }

    $categoryId = (int) admin_parse_strict_int($merged['category_id']);
    $name = trim((string) $merged['name']);
    $price = (float) $merged['price'];
    $stock = (int) admin_parse_strict_int($merged['stock']);

    $updateStmt = $pdo->prepare(
        'UPDATE products SET category_id = :category_id, name = :name, price = :price, stock = :stock WHERE id = :id'
    );
    $updateStmt->execute([
        ':category_id' => $categoryId,
        ':name'        => $name,
        ':price'       => $price,
        ':stock'       => $stock,
        ':id'          => $id,
    ]);

    admin_log_action($pdo, $adminId, 'UPDATE_PRODUCT #' . $id . ' (' . $name . ')');

    send_json(200, [
        'id'          => $id,
        'category_id' => $categoryId,
        'name'        => $name,
        'price'       => $price,
        'stock'       => $stock,
    ]);
}

/**
 * DELETE /api/admin/products/{id}
 * Delete an existing product and return 200, 404 if not found, or 409 if in use.
 */
function admin_delete_product(PDO $pdo, int $adminId, int $id): void
{
    $findStmt = $pdo->prepare('SELECT id, name FROM products WHERE id = :id');
    $findStmt->execute([':id' => $id]);
    $existing = $findStmt->fetch();

    if (!$existing) {
        send_error(404, 'NOT_FOUND');
    }

    try {
        $deleteStmt = $pdo->prepare('DELETE FROM products WHERE id = :id');
        $deleteStmt->execute([':id' => $id]);

        if ($deleteStmt->rowCount() === 0) {
            send_error(404, 'NOT_FOUND');
        }
    } catch (PDOException $e) {
        $sqlState = (string) $e->getCode();
        $errorInfoCode = isset($e->errorInfo[0]) ? (string) $e->errorInfo[0] : '';
        $message = strtolower($e->getMessage());

        $isForeignKeyError = $sqlState === '23000'
            || $sqlState === '23503'
            || $errorInfoCode === '23000'
            || $errorInfoCode === '23503'
            || str_contains($message, 'foreign key')
            || str_contains($message, 'constraint failed');

        if ($isForeignKeyError) {
            send_error(409, 'PRODUCT_IN_USE', [
                'message' => 'Cannot delete product because it is referenced by existing carts or orders.',
            ]);
        }

        throw $e;
    }

    admin_log_action($pdo, $adminId, 'DELETE_PRODUCT #' . $id . ' (' . $existing['name'] . ')');

    send_json(200, ['deleted' => true]);
}

/**
 * GET /api/admin/reports/sales
 * Read sales rows from v_sales view and return rows + total revenue.
 */
function admin_sales_report(PDO $pdo): void
{
    $stmt = $pdo->query('SELECT order_id, user_id, total, created_at FROM v_sales ORDER BY order_id ASC');
    $rows = $stmt->fetchAll();

    $data = [];
    $revenue = 0.0;

    foreach ($rows as $row) {
        $orderId = (int) $row['order_id'];
        $userId = (int) $row['user_id'];
        $total = (float) $row['total'];
        $createdAt = (string) $row['created_at'];

        $data[] = [
            'order_id'   => $orderId,
            'user_id'    => $userId,
            'total'      => $total,
            'created_at' => $createdAt,
        ];

        $revenue += $total;
    }

    send_json(200, [
        'data'    => $data,
        'revenue' => $revenue,
    ]);
}