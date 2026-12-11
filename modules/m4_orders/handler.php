<?php
declare(strict_types=1);

/**
 * M4 — Orders / Checkout   (contract: contracts/orders.md)
 *
 *   POST /api/orders        checkout: turn my cart into an order
 *   GET  /api/orders        my order history
 *   GET  /api/orders/{id}   one order with its items (owner or admin only)
 */

$rest = $GLOBALS['__route']['rest'] ?? '';
$method = http_method();
$pdo = db();

// Every orders endpoint needs a logged-in user (session is set by M1 login)
if (empty($_SESSION['user_id'])) {
    send_error(401, 'AUTH_REQUIRED');
}

$user_id = (int) $_SESSION['user_id'];

// Load the items of one order and return the full order in the contract shape
function getOrderWithItems(PDO $pdo, array $order): array
{
    $stmt = $pdo->prepare(
        "SELECT product_id, qty, unit_price
         FROM order_items
         WHERE order_id = ?
         ORDER BY id"
    );
    $stmt->execute([(int) $order['id']]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $items = [];
    foreach ($rows as $row) {
        $items[] = [
            'product_id' => (int) $row['product_id'],
            'qty' => (int) $row['qty'],
            'unit_price' => (float) $row['unit_price']
        ];
    }

    return [
        'id' => (int) $order['id'],
        'user_id' => (int) $order['user_id'],
        'total' => (float) $order['total'],
        'created_at' => $order['created_at'],
        'items' => $items
    ];
}

switch ($method) {

    // ---------------- POST /api/orders  (checkout) ----------------
    case 'POST':

        if ($rest !== '') {
            send_error(404, 'NOT_FOUND');
        }

        // 1) Read the user's cart together with the current price and stock
        $stmt = $pdo->prepare(
            "SELECT cart_items.product_id,
                    cart_items.qty,
                    products.price,
                    products.stock
             FROM cart_items, products
             WHERE cart_items.product_id = products.id
             AND cart_items.user_id = ?
             ORDER BY cart_items.id"
        );
        $stmt->execute([$user_id]);
        $cart = $stmt->fetchAll(PDO::FETCH_ASSOC);

        // 2) Empty cart -> 400
        if (count($cart) === 0) {
            send_error(400, 'CART_EMPTY');
        }

        // 3) Add up the quantity per product (the same product can be in
        //    the cart on more than one line) and check there is enough stock
        $needed = [];
        foreach ($cart as $line) {
            $pid = (int) $line['product_id'];
            $needed[$pid] = ($needed[$pid] ?? 0) + (int) $line['qty'];
        }
        foreach ($cart as $line) {
            $pid = (int) $line['product_id'];
            if ($needed[$pid] > (int) $line['stock']) {
                send_error(409, 'INSUFFICIENT_STOCK', ['product_id' => $pid]);
            }
        }

        // 4) Calculate the total from the real prices in the database
        $total = 0;
        foreach ($cart as $line) {
            $total += (float) $line['price'] * (int) $line['qty'];
        }
        $total = round($total, 2);

        $created_at = gmdate('Y-m-d\TH:i:s\Z');   // ISO-8601 time (UTC)

        // 5) Save everything in ONE transaction: if any step fails,
        //    nothing is saved (no half order, no lost stock)
        $pdo->beginTransaction();
        try {
            $order_id = db_insert_and_get_id($pdo, 'orders', [
                'user_id' => $user_id,
                'total' => $total,
                'created_at' => $created_at
            ]);

            $addItem = $pdo->prepare(
                "INSERT INTO order_items (order_id, product_id, qty, unit_price)
                 VALUES (?, ?, ?, ?)"
            );
            $lowerStock = $pdo->prepare(
                "UPDATE products SET stock = stock - ?
                 WHERE id = ? AND stock >= ?"
            );

            foreach ($cart as $line) {
                $pid = (int) $line['product_id'];
                $qty = (int) $line['qty'];

                $addItem->execute([$order_id, $pid, $qty, (float) $line['price']]);

                // Only lowers stock if there is still enough (safe if two
                // people check out at the same moment)
                $lowerStock->execute([$qty, $pid, $qty]);
                if ($lowerStock->rowCount() === 0) {
                    $pdo->rollBack();
                    send_error(409, 'INSUFFICIENT_STOCK', ['product_id' => $pid]);
                }
            }

            // 6) Clear the cart
            $clear = $pdo->prepare("DELETE FROM cart_items WHERE user_id = ?");
            $clear->execute([$user_id]);

            $pdo->commit();
        } catch (PDOException $e) {
            $pdo->rollBack();
            send_error(500, 'SERVER_ERROR');
        }

        send_json(201, getOrderWithItems($pdo, [
            'id' => $order_id,
            'user_id' => $user_id,
            'total' => $total,
            'created_at' => $created_at
        ]));

        break;

    case 'GET':

        // ---------------- GET /api/orders  (my history) ----------------
        if ($rest === '') {
            $stmt = $pdo->prepare(
                "SELECT id, total, created_at
                 FROM orders
                 WHERE user_id = ?
                 ORDER BY id DESC"
            );
            $stmt->execute([$user_id]);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

            $orders = [];
            foreach ($rows as $row) {
                $orders[] = [
                    'id' => (int) $row['id'],
                    'total' => (float) $row['total'],
                    'created_at' => $row['created_at']
                ];
            }

            send_json(200, ['data' => $orders]);
        }

        // ---------------- GET /api/orders/{id}  (one order) ----------------
        if (!preg_match('#^/(\d+)$#', $rest, $matches)) {
            send_error(404, 'NOT_FOUND');
        }

        $order_id = (int) $matches[1];

        $stmt = $pdo->prepare("SELECT id, user_id, total, created_at FROM orders WHERE id = ?");
        $stmt->execute([$order_id]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$order) {
            send_error(404, 'NOT_FOUND');
        }

        // Only the owner of the order, or an admin, may see it
        if ((int) $order['user_id'] !== $user_id) {
            $stmt = $pdo->prepare("SELECT is_admin FROM users WHERE id = ?");
            $stmt->execute([$user_id]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$user || (int) $user['is_admin'] !== 1) {
                send_error(403, 'FORBIDDEN');
            }
        }

        send_json(200, getOrderWithItems($pdo, $order));

        break;

    default:
        send_error(404, 'NOT_FOUND');
}
