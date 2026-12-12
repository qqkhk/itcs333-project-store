<?php
declare(strict_types=1);

/**
 * ITCS333 Project — M2 Catalog
 * Implements the endpoints defined in contracts/catalog.md.
 */

$rest = $GLOBALS['__route']['rest'] ?? '';


// 1. GET /api/catalog/products
// List all products, with optional category and search filters.

if ($rest === '/products' && http_method() === 'GET') {

    $pdo = db();

    $sql = 'SELECT id, category_id, name, price, stock FROM products';

    $conditions = [];
    $params = [];

    // Filter products by category ID.
    $categoryId = param_id(
        isset($_GET['category_id']) ? (string) $_GET['category_id'] : null
    );

    if ($categoryId !== null) {
        $conditions[] = 'category_id = :category_id';
        $params[':category_id'] = $categoryId;
    }

    // Search products by name.
    $q = trim((string) ($_GET['q'] ?? ''));

    if ($q !== '') {
        $conditions[] = 'name LIKE :q';
        $params[':q'] = '%' . $q . '%';
    }

    // Add WHERE if filters are provided.
    if (count($conditions) > 0) {
        $sql .= ' WHERE ' . implode(' AND ', $conditions);
    }

    $sql .= ' ORDER BY id';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    $products = $stmt->fetchAll();

    // Convert database values to the required types.
    foreach ($products as &$product) {
        $product['id'] = (int) $product['id'];
        $product['category_id'] = (int) $product['category_id'];
        $product['price'] = (float) $product['price'];
        $product['stock'] = (int) $product['stock'];
    }
    unset($product);

    send_json(200, ['data' => $products]);
}


// 2. GET /api/catalog/products/{id}
// Get one product using its ID.

if (preg_match('#^/products/([^/]+)$#', $rest, $matches)
    && http_method() === 'GET') {

    $id = param_id($matches[1]);

    if ($id === null) {
        send_error(404, 'NOT_FOUND');
    }

    $pdo = db();

    $sql = 'SELECT id, category_id, name, price, stock
            FROM products
            WHERE id = :id';

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);

    $product = $stmt->fetch();

    // Return 404 if the product does not exist.
    if (!$product) {
        send_error(404, 'NOT_FOUND');
    }

    // Convert values to the required types.
    $product['id'] = (int) $product['id'];
    $product['category_id'] = (int) $product['category_id'];
    $product['price'] = (float) $product['price'];
    $product['stock'] = (int) $product['stock'];

    send_json(200, $product);
}


// 3. GET /api/catalog/categories
// List all categories.

if ($rest === '/categories' && http_method() === 'GET') {

    $pdo = db();

    $sql = 'SELECT id, name FROM categories ORDER BY id';

    $stmt = $pdo->prepare($sql);
    $stmt->execute();

    $categories = $stmt->fetchAll();

    // Convert category IDs to integers.
    foreach ($categories as &$category) {
        $category['id'] = (int) $category['id'];
    }
    unset($category);

    send_json(200, ['data' => $categories]);
}


// Return an error for unsupported endpoints.
send_error(501, 'NOT_IMPLEMENTED', [
    'module' => 'm2_catalog',
    'rest' => $rest
]);
