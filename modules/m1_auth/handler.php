<?php
declare(strict_types=1);

/**
 * ITCS333 Project — m1_auth handler.
 */

$rest = $GLOBALS['__route']['rest'] ?? '';
$pdo = db();

if ($rest === '/register' && http_method() === 'POST') {

    $data = json_body();

    $username = $data['username'] ?? '';
    $password = $data['password'] ?? '';
    $isAdmin = $data['is_admin'] ?? 0;

    $errors = [];

    if (!is_string($username) || trim($username) === '') {
        $errors['username'] = 'required';
    } elseif (strlen($username) > 50) {
        $errors['username'] = 'invalid';
    }

    if (!is_string($password) || $password === '') {
        $errors['password'] = 'required';
    }

    if (!is_int($isAdmin) || ($isAdmin !== 0 && $isAdmin !== 1)) {
        $errors['is_admin'] = 'invalid';
    }

    if (!empty($errors)) {
        send_error(422, 'VALIDATION', ['fields' => $errors]);
    }

    $stmt = $pdo->prepare(
        'SELECT id FROM users WHERE username = :username'
    );
    $stmt->execute(['username' => $username]);

    if ($stmt->fetch() !== false) {
        send_error(409, 'USERNAME_TAKEN');
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);

    $id = db_insert_and_get_id($pdo, 'users', [
        'username' => trim($username),
        'password_hash' => $passwordHash,
        'is_admin' => $isAdmin
    ]);

    send_json(201, [
        'id' => $id,
        'username' => trim($username),
        'is_admin' => $isAdmin
    ]);
}

if ($rest === '/login' && http_method() === 'POST') {

    $data = json_body();

    $username = $data['username'] ?? '';
    $password = $data['password'] ?? '';

    if (!is_string($username) || !is_string($password)) {
        send_error(401, 'INVALID_CREDENTIALS');
    }

    $stmt = $pdo->prepare(
        'SELECT id, username, password_hash, is_admin
         FROM users
         WHERE username = :username'
    );
    $stmt->execute(['username' => $username]);

    $user = $stmt->fetch();

    if (
        $user === false ||
        !password_verify($password, $user['password_hash'])
    ) {
        send_error(401, 'INVALID_CREDENTIALS');
    }

    session_regenerate_id(true);

    $_SESSION['user_id'] = (int) $user['id'];
    $_SESSION['username'] = $user['username'];

    send_json(200, [
        'id' => (int) $user['id'],
        'username' => $user['username'],
        'is_admin' => (int) $user['is_admin'],
        'token' => session_id()
    ]);
}

if ($rest === '/logout' && http_method() === 'POST') {

    $_SESSION = [];

    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();

        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params['path'],
            $params['domain'],
            $params['secure'],
            $params['httponly']
        );
    }

    session_destroy();

    send_json(200, ['ok' => true]);
}

if ($rest === '/me' && http_method() === 'GET') {

    if (!isset($_SESSION['user_id'])) {
        send_error(401, 'AUTH_REQUIRED');
    }

    $stmt = $pdo->prepare(
        'SELECT id, username, is_admin
         FROM users
         WHERE id = :id'
    );
    $stmt->execute([
        'id' => (int) $_SESSION['user_id']
    ]);

    $user = $stmt->fetch();

    if ($user === false) {
        send_error(401, 'AUTH_REQUIRED');
    }

    send_json(200, [
        'id' => (int) $user['id'],
        'username' => $user['username'],
        'is_admin' => (int) $user['is_admin']
    ]);
}

send_error(404, 'NOT_FOUND');