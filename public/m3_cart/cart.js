'use strict';

// The shared storefront loader isn't needed here. Load the catalog only once.
document.removeEventListener('DOMContentLoaded', loadProducts);

const form = document.getElementById('cartForm');
const productSelect = document.getElementById('productId');
const addButton = document.getElementById('addButton');
const cartItems = document.getElementById('cartItems');
const cartStatus = document.getElementById('cartStatus');
const productNames = new Map();

function positiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function readQuantity(value) {
  const qty = Number(value);
  if (!/^\d+$/.test(value) || !positiveInteger(qty)) {
    showBanner('Enter a positive whole number for quantity.');
    return null;
  }
  return qty;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function productName(id) {
  return productNames.get(id) || 'Product ID: ' + id;
}

async function loadCatalog() {
  const res = await apiFetch('/api/catalog/products');
  const body = res?.ok ? await readJson(res) : null;
  const notice = document.getElementById('catalogNotice');

  if (!Array.isArray(body?.data)) {
    notice.textContent = 'Catalog unavailable. Cart items are shown by product ID. Reload to retry.';
    productSelect.options[0].text = 'Catalog unavailable';
    return;
  }

  for (const product of body.data) {
    if (!positiveInteger(product?.id) || typeof product.name !== 'string') continue;
    productNames.set(product.id, product.name);
    productSelect.add(new Option(product.name, product.id));
  }

  productSelect.options[0].text = productNames.size ? 'Choose a product' : 'No products available';
  productSelect.disabled = addButton.disabled = productNames.size === 0;

  // Cart requests can finish before the catalog.
  for (const cell of cartItems.querySelectorAll('[data-product-id]')) {
    cell.textContent = productName(Number(cell.dataset.productId));
  }
}

async function cartRequest(method, path = '', data) {
  hideBanner();
  const options = { method };
  if (data) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const res = await apiFetch('/api/cart' + path, options);
  if (!res) return null; // apiFetch displays network and 503 errors.

  if (res.status === 401) {
    cartItems.replaceChildren();
    document.getElementById('total').textContent = '--';
    showBanner('Please log in to view or change your cart. Use Login above.');
    return null;
  }
  if (res.status === 404) {
    showBanner(method === 'POST' ? 'Product not found.' : 'Cart item not found. Reload the cart.');
    return null;
  }
  if (res.status === 422) {
    showBanner('Check the product and enter a positive whole number for quantity.');
    return null;
  }
  if (!res.ok) {
    showBanner('Cart request failed. Please try again.');
    return null;
  }

  const body = await readJson(res);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    showBanner('Invalid cart response. Reload the page to check your cart.');
    return null;
  }
  return body;
}

function validItem(item) {
  return positiveInteger(item?.id) && positiveInteger(item.product_id) &&
    positiveInteger(item.qty) && Number.isFinite(item.unit_price) && Number.isFinite(item.subtotal);
}

function displayItem(item) {
  const row = cartItems.insertRow();
  function addCell(label, text) {
    const cell = row.insertCell();
    cell.dataset.label = label;
    cell.textContent = text;
    return cell;
  }

  addCell('Product', productName(item.product_id)).dataset.productId = item.product_id;
  addCell('Quantity', item.qty);
  addCell('Unit Price', '$' + item.unit_price.toFixed(2));
  addCell('Subtotal', '$' + item.subtotal.toFixed(2));

  const actions = addCell('Actions', '');
  actions.className = 'actions';
  const update = document.createElement('button');
  update.textContent = 'Update';
  update.onclick = () => updateCart(item.id, item.qty);
  const remove = document.createElement('button');
  remove.textContent = 'Remove';
  remove.onclick = () => removeCart(item.id);
  actions.append(update, remove);
}

async function loadCart() {
  const body = await cartRequest('GET');
  cartStatus.textContent = '';
  if (!body) return;
  if (!Array.isArray(body.data) || !body.data.every(validItem) || !Number.isFinite(body.total)) {
    showBanner('Invalid cart data. Reload the page to try again.');
    return;
  }

  cartItems.replaceChildren();
  body.data.forEach(displayItem);
  if (!body.data.length) cartStatus.textContent = 'Your cart is empty.';
  document.getElementById('total').textContent = body.total.toFixed(2);
}

async function addToCart(event) {
  event.preventDefault();
  const productId = Number(productSelect.value);
  if (!positiveInteger(productId)) {
    showBanner('Choose a product first.');
    return;
  }
  const qty = readQuantity(document.getElementById('quantity').value);
  if (!qty) return;

  addButton.disabled = true;
  const item = await cartRequest('POST', '', { product_id: productId, qty });
  addButton.disabled = false;
  if (!item) return;
  if (!validItem(item)) {
    showBanner('Could not confirm the addition. Reload to check your cart.');
    return;
  }
  form.reset();
  await loadCart();
}

async function updateCart(id, oldQty) {
  const value = prompt('Enter new quantity:', oldQty);
  if (value === null) return;
  const qty = readQuantity(value);
  if (!qty) return;

  const item = await cartRequest('PATCH', '/' + id, { qty });
  if (!item) return;
  if (item.id !== id || item.qty !== qty) {
    showBanner('Could not confirm the quantity change.');
    return;
  }
  await loadCart();
}

async function removeCart(id) {
  if (!confirm('Remove this product?')) return;
  const result = await cartRequest('DELETE', '/' + id);
  if (!result) return;
  if (result.deleted !== true) {
    showBanner('Removal was not confirmed. Reload to check your cart.');
    return;
  }
  await loadCart();
}

form.addEventListener('submit', addToCart);
loadCart();
loadCatalog();
