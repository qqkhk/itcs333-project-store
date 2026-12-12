<?php

// M1 Auth

$rest = $GLOBALS['__route']['rest'] ?? '';
$pdo = db();

if ($rest === '/register' && http_method() === 'POST') {

    $data = json_body();

    $username = trim($data['username'] ?? '');
    $password = $data['password'] ?? '';
    $isAdmin = (int) ($data['is_admin'] ?? 0);

    $errors = [];

    if ($username === '') {
        $errors['username'] = 'required';
    }

    if ($password === '') {
        $errors['password'] = 'required';
    }

    if (!empty($errors)) {
        send_error(422, 'VALIDATION', ['fields' => $errors]);
    }

    $stmt = $pdo->prepare(
        'SELECT id FROM users WHERE username = ?'
    );

    $stmt->execute([$username]);

    if ($stmt->fetch()) {
        send_error(409, 'USERNAME_TAKEN');
    }

    $id = db_insert_and_get_id($pdo, 'users', [
        'username' => $username,
        'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        'is_admin' => $isAdmin
    ]);

    send_json(201, [
        'id' => $id,
        'username' => $username,
        'is_admin' => $isAdmin
    ]);
}

if ($rest === '/login' && http_method() === 'POST') {

    $data = json_body();

    $username = trim($data['username'] ?? '');
    $password = $data['password'] ?? '';

    $stmt = $pdo->prepare(
        'SELECT id, username, password_hash, is_admin
         FROM users
         WHERE username = ?'
    );

    $stmt->execute([$username]);

    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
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

    session_destroy();

    send_json(200, [
        'ok' => true
    ]);
}

if ($rest === '/me' && http_method() === 'GET') {

    if (!isset($_SESSION['user_id'])) {
        send_error(401, 'AUTH_REQUIRED');
    }

    $stmt = $pdo->prepare(
        'SELECT id, username, is_admin
         FROM users
         WHERE id = ?'
    );

    $stmt->execute([
        $_SESSION['user_id']
    ]);

    $user = $stmt->fetch();

    if (!$user) {
        send_error(401, 'AUTH_REQUIRED');
    }

    send_json(200, [
        'id' => (int) $user['id'],
        'username' => $user['username'],
        'is_admin' => (int) $user['is_admin']
    ]);
}

send_error(404, 'NOT_FOUND');