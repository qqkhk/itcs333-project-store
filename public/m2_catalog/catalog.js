'use strict';

// Get the HTML elements
const productsGrid = document.getElementById('products-grid');
const searchInput = document.getElementById('search-input');
const searchButton = document.getElementById('search-button');
const categoryFilter = document.getElementById('category-filter');
const productDetails = document.getElementById('product-details');
const detailsContent = document.getElementById('details-content');
const backButton = document.getElementById('back-button');

// Load all products or filtered products
async function loadProducts() {
    productsGrid.innerHTML = '<p>Loading products...</p>';

    const search = searchInput.value.trim();
    const category = categoryFilter.value;

    const params = new URLSearchParams();

    if (search !== '') {
        params.append('q', search);
    }

    if (category !== '') {
        params.append('category_id', category);
    }

    let url = '/api/catalog/products';

    if (params.toString() !== '') {
        url += '?' + params.toString();
    }

    const response = await apiFetch(url);

    if (!response) {
        productsGrid.innerHTML = '<p>Unable to load products.</p>';
        return;
    }

    if (!response.ok) {
        productsGrid.innerHTML = '<p>Something went wrong while loading products.</p>';
        return;
    }

    const result = await response.json();

    displayProducts(result.data);
}

// Display products on the page
function displayProducts(products) {
    if (!products || products.length === 0) {
        productsGrid.innerHTML = '<p>No products found.</p>';
        return;
    }

    productsGrid.innerHTML = products.map(product => `
        <div class="product-card">
            <h3>${escapeHtml(product.name)}</h3>
            <p>Price: $${Number(product.price).toFixed(2)}</p>
            <p>Stock: ${Number(product.stock)}</p>
            <button class="details-button" data-id="${Number(product.id)}">
                View Details
            </button>
        </div>
    `).join('');
}

// Load all categories
async function loadCategories() {
    const response = await apiFetch('/api/catalog/categories');

    if (!response || !response.ok) {
        return;
    }

    const result = await response.json();

    if (!result.data) {
        return;
    }

    result.data.forEach(category => {
        const option = document.createElement('option');

        option.value = category.id;
        option.textContent = category.name;

        categoryFilter.appendChild(option);
    });
}

// Load details of one product
async function loadProductDetails(id) {
    const response = await apiFetch('/api/catalog/products/' + id);

    if (!response) {
        return;
    }

    if (response.status === 404) {
        detailsContent.innerHTML = '<p>Product not found.</p>';
        showProductDetails();
        return;
    }

    if (!response.ok) {
        detailsContent.innerHTML = '<p>Unable to load product details.</p>';
        showProductDetails();
        return;
    }

    const product = await response.json();

    detailsContent.innerHTML = `
        <h3>${escapeHtml(product.name)}</h3>
        <p><strong>Product ID:</strong> ${Number(product.id)}</p>
        <p><strong>Category ID:</strong> ${Number(product.category_id)}</p>
        <p><strong>Price:</strong> $${Number(product.price).toFixed(2)}</p>
        <p><strong>Stock:</strong> ${Number(product.stock)}</p>
    `;

    showProductDetails();
}

// Show the product details section
function showProductDetails() {
    document.querySelector('.catalog').hidden = true;
    productDetails.hidden = false;
}

// Return to the products list
function backToProducts() {
    productDetails.hidden = true;
    document.querySelector('.catalog').hidden = false;
}

// Search button
searchButton.addEventListener('click', loadProducts);

// Search when pressing Enter
searchInput.addEventListener('keydown', function(event) {
    if (event.key === 'Enter') {
        loadProducts();
    }
});

// Filter products when category changes
categoryFilter.addEventListener('change', loadProducts);

// Handle View Details buttons
productsGrid.addEventListener('click', function(event) {
    if (event.target.classList.contains('details-button')) {
        const productId = event.target.dataset.id;
        loadProductDetails(productId);
    }
});

// Back button
backButton.addEventListener('click', backToProducts);

// Start the catalog
async function initializeCatalog() {
    await loadCategories();
    await loadProducts();
}

initializeCatalog();
