'use strict';

// Keeps products shown in the table so Edit and Delete work directly from the browser.
const productsMap = new Map();

function showStatus(message) {
  const el = document.getElementById('status-banner');
  if (!el) return;
  hideBanner();
  el.textContent = message;
  el.style.display = 'block';
}

function hideStatus() {
  const el = document.getElementById('status-banner');
  if (el) {
    el.textContent = '';
    el.style.display = 'none';
  }
}

function showAdminError(message) {
  hideStatus();
  showBanner(message);
}

function formatApiError(status, body) {
  if (body && body.fields && typeof body.fields === 'object') {
    const details = Object.entries(body.fields)
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    return `${body.error || 'ERROR'} (${status}) — ${details}`;
  }
  if (body && body.error) {
    return `${body.error} (${status})`;
  }
  return `Request failed with status ${status}`;
}

function extractCurrentUser(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.user && typeof body.user === 'object') return body.user;
  if (body.data && typeof body.data === 'object' && body.data.user && typeof body.data.user === 'object') {
    return body.data.user;
  }
  if (body.data && typeof body.data === 'object' && ('is_admin' in body.data || 'id' in body.data)) {
    return body.data;
  }
  if ('is_admin' in body || 'id' in body) {
    return body;
  }
  return null;
}

function isAdminFlag(val) {
  return val === true || val === 1 || val === '1';
}

async function verifyAdminAccess() {
  const adminContent = document.getElementById('admin-content');
  if (adminContent) {
    adminContent.style.display = 'none';
  }

  const res = await apiFetch('/api/auth/me');
  if (!res) {
    showAdminError('Admin access is required. Please log in using the Login link above.');
    return;
  }

  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    showAdminError('Unable to verify session: invalid response from /api/auth/me.');
    return;
  }

  if (!res.ok) {
    showAdminError('Admin access is required. Please log in using the Login link above.');
    return;
  }

  const user = extractCurrentUser(body);
  if (!user || !isAdminFlag(user.is_admin)) {
    showAdminError('Forbidden: your account does not have administrator privileges.');
    return;
  }

  if (adminContent) {
    adminContent.style.display = 'block';
  }
}

function renderProductsTable() {
  const tbody = document.getElementById('products-tbody');
  if (!tbody) return;

  if (productsMap.size === 0) {
    tbody.innerHTML = '<tr><td colspan="6">No products in list. Click "Load Catalog" or create a product above.</td></tr>';
    return;
  }

  tbody.innerHTML = Array.from(productsMap.values()).map((p) => `
    <tr>
      <td>${escapeHtml(p.id)}</td>
      <td>${escapeHtml(p.category_id)}</td>
      <td>${escapeHtml(p.name)}</td>
      <td>$${Number(p.price).toFixed(2)}</td>
      <td>${escapeHtml(p.stock)}</td>
      <td class="actions-cell">
        <button type="button" class="secondary" onclick="startEditProduct(${Number(p.id)})">Edit</button>
        <button type="button" class="danger" onclick="deleteProduct(${Number(p.id)})">Delete</button>
      </td>
    </tr>
  `).join('');
}

async function loadCatalogProducts() {
  hideBanner();
  hideStatus();

  const res = await apiFetch('/api/catalog/products');
  if (!res) return;

  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    body = null;
  }

  if (!res.ok) {
    showAdminError(formatApiError(res.status, body));
    return;
  }

  const items = Array.isArray(body && body.data) ? body.data : [];
  productsMap.clear();
  for (const item of items) {
    if (item && typeof item.id !== 'undefined') {
      productsMap.set(Number(item.id), item);
    }
  }

  renderProductsTable();
  showStatus(`Loaded ${productsMap.size} product(s) from catalog.`);
}

function startEditProduct(id) {
  const product = productsMap.get(Number(id));
  if (!product) {
    showAdminError(`Product #${id} not found in table.`);
    return;
  }

  document.getElementById('product-id').value = String(product.id);
  document.getElementById('category-id').value = String(product.category_id);
  document.getElementById('product-name').value = String(product.name);
  document.getElementById('product-price').value = String(product.price);
  document.getElementById('product-stock').value = String(product.stock);

  document.getElementById('form-title').textContent = `Edit Product #${product.id}`;
  document.getElementById('save-btn').textContent = 'Update Product';
  document.getElementById('cancel-edit-btn').style.display = 'inline-block';
}

function resetProductForm() {
  document.getElementById('product-id').value = '';
  document.getElementById('product-name').value = '';
  document.getElementById('product-price').value = '';
  document.getElementById('product-stock').value = '';
  document.getElementById('form-title').textContent = 'Create Product';
  document.getElementById('save-btn').textContent = 'Save Product';
  document.getElementById('cancel-edit-btn').style.display = 'none';
}

async function handleProductSubmit(event) {
  event.preventDefault();
  hideBanner();
  hideStatus();

  const idRaw = document.getElementById('product-id').value.trim();
  const payload = {
    category_id: Number(document.getElementById('category-id').value),
    name: document.getElementById('product-name').value.trim(),
    price: Number(document.getElementById('product-price').value),
    stock: Number(document.getElementById('product-stock').value),
  };

  const isEdit = idRaw !== '';
  const url = isEdit ? `/api/admin/products/${encodeURIComponent(idRaw)}` : '/api/admin/products';
  const method = isEdit ? 'PUT' : 'POST';

  const res = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res) return;

  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    body = null;
  }

  if (!res.ok) {
    showAdminError(formatApiError(res.status, body));
    return;
  }

  if (body && typeof body.id !== 'undefined') {
    productsMap.set(Number(body.id), body);
    renderProductsTable();
  }

  resetProductForm();
  showStatus(isEdit ? `Updated product #${body.id}.` : `Created product #${body.id}.`);
}

async function deleteProduct(id) {
  hideBanner();
  hideStatus();

  const res = await apiFetch(`/api/admin/products/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });

  if (!res) return;

  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    showAdminError(`Failed to delete product #${id}: invalid JSON response.`);
    return;
  }

  if (!res.ok) {
    showAdminError(formatApiError(res.status, body));
    return;
  }

  if (!body || body.deleted !== true) {
    showAdminError(`Failed to delete product #${id}: server did not confirm deletion.`);
    return;
  }

  productsMap.delete(Number(id));
  renderProductsTable();
  if (document.getElementById('product-id').value === String(id)) {
    resetProductForm();
  }
  showStatus(`Deleted product #${id}.`);
}

async function loadSalesReport() {
  hideBanner();
  hideStatus();

  const res = await apiFetch('/api/admin/reports/sales');
  if (!res) return;

  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    body = null;
  }

  if (!res.ok) {
    showAdminError(formatApiError(res.status, body));
    return;
  }

  const rows = Array.isArray(body && body.data) ? body.data : [];
  const revenue = Number((body && body.revenue) || 0);

  const revEl = document.getElementById('revenue-summary');
  if (revEl) {
    revEl.textContent = `Total Revenue: $${revenue.toFixed(2)}`;
  }

  const tbody = document.getElementById('sales-tbody');
  if (!tbody) return;

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4">No sales recorded yet.</td></tr>';
  } else {
    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td>${escapeHtml(r.order_id)}</td>
        <td>${escapeHtml(r.user_id)}</td>
        <td>$${Number(r.total).toFixed(2)}</td>
        <td>${escapeHtml(r.created_at)}</td>
      </tr>
    `).join('');
  }

  showStatus('Sales report loaded.');
}

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('product-form');
  if (form) {
    form.addEventListener('submit', handleProductSubmit);
  }

  const cancelBtn = document.getElementById('cancel-edit-btn');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', resetProductForm);
  }

  const loadBtn = document.getElementById('load-catalog-btn');
  if (loadBtn) {
    loadBtn.addEventListener('click', loadCatalogProducts);
  }

  const reportBtn = document.getElementById('refresh-report-btn');
  if (reportBtn) {
    reportBtn.addEventListener('click', loadSalesReport);
  }

  verifyAdminAccess();
});