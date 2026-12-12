'use strict';

// Load the logged-in user's order history into the table
async function loadOrders() {

    const res = await apiFetch('/api/orders');

    if (!res) return;   // apiFetch already showed a banner (503 / network)

    if (res.status === 401) {
        showBanner('Please log in to see your orders.');
        return;
    }

    if (!res.ok) {
        showBanner('Unable to load orders.');
        return;
    }

    const body = await res.json();

    const orderList = document.getElementById('orderList');
    orderList.innerHTML = '';

    if (body.data.length === 0) {
        orderList.innerHTML = '<tr><td colspan="4">No orders yet.</td></tr>';
        return;
    }

    body.data.forEach(function (order) {

        const row = document.createElement('tr');

        row.innerHTML = `
            <td>${order.id}</td>
            <td>${escapeHtml(order.created_at)}</td>
            <td>${Number(order.total).toFixed(2)}</td>
            <td><button onclick="showOrder(${order.id})">View</button></td>
        `;

        orderList.appendChild(row);
    });
}

// Checkout: turn the cart into an order
async function checkout() {

    hideBanner();
    document.getElementById('message').textContent = '';

    const res = await apiFetch('/api/orders', { method: 'POST' });

    if (!res) return;

    const body = await res.json();

    if (res.status === 201) {
        document.getElementById('message').textContent =
            'Order #' + body.id + ' placed. Total: $' + Number(body.total).toFixed(2);
        loadOrders();
        showOrder(body.id);
    } else if (body.error === 'CART_EMPTY') {
        showBanner('Your cart is empty.');
    } else if (body.error === 'INSUFFICIENT_STOCK') {
        showBanner('Not enough stock for product #' + body.product_id + '.');
    } else if (body.error === 'AUTH_REQUIRED') {
        showBanner('Please log in first.');
    } else {
        showBanner('Unable to place order.');
    }
}

// Show one order with its items
async function showOrder(id) {

    hideBanner();

    const res = await apiFetch('/api/orders/' + id);

    if (!res) return;

    if (!res.ok) {
        showBanner('Unable to load order #' + id + '.');
        return;
    }

    const order = await res.json();

    document.getElementById('detailId').textContent = order.id;
    document.getElementById('detailDate').textContent = order.created_at;
    document.getElementById('detailTotal').textContent = Number(order.total).toFixed(2);

    const items = document.getElementById('detailItems');
    items.innerHTML = '';

    order.items.forEach(function (item) {

        const row = document.createElement('tr');

        row.innerHTML = `
            <td>${item.product_id}</td>
            <td>${item.qty}</td>
            <td>${Number(item.unit_price).toFixed(2)}</td>
            <td>${(item.unit_price * item.qty).toFixed(2)}</td>
        `;

        items.appendChild(row);
    });

    document.getElementById('orderDetail').style.display = 'block';
}

document.getElementById('checkoutBtn').addEventListener('click', checkout);
document.addEventListener('DOMContentLoaded', loadOrders);
