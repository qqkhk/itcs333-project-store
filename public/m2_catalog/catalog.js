'use strict';

// Get the HTML elements
const productsGrid = document.getElementById('products-grid');
const searchInput = document.getElementById('search-input');
const searchButton = document.getElementById('search-button');
const categoryFilter = document.getElementById('category-filter');
const productDetails = document.getElementById('product-details');
const detailsContent = document.getElementById('details-content');
const backButton = document.getElementById('back-button');
const cartMessage = document.getElementById('cart-message');

// Display messages related to adding products to the cart
function showCartMessage(message, type) {
    cartMessage.textContent = message;
    cartMessage.className = 'cart-message ' + type;
}

// Load all products or filtered products
async function loadCatalogProducts() {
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
        productsGrid.innerHTML =
            '<p>Something went wrong while loading products.</p>';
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

            <button
                class="details-button"
                data-id="${Number(product.id)}">
                View Details
            </button>

            <div class="add-to-cart-section">
                <label>
                    Quantity:
                    <input
                        type="number"
                        class="quantity-input"
                        min="1"
                        value="1"
                        data-id="${Number(product.id)}">
                </label>

                <button
                    class="add-to-cart-button"
                    data-id="${Number(product.id)}">
                    Add to Cart
                </button>
            </div>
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
        detailsContent.innerHTML =
            '<p>Unable to load product details.</p>';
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

// Add a product to the cart
async function addToCart(productId, quantity) {
    showCartMessage('', '');

    if (!Number.isInteger(quantity) || quantity < 1) {
        showCartMessage('Please enter a valid quantity.', 'error');
        return;
    }

    const response = await apiFetch('/api/cart', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            product_id: Number(productId),
            qty: quantity
        })
    });

    if (!response) {
        showCartMessage(
            'Unable to connect to the server. Please try again.',
            'error'
        );
        return;
    }

    if (response.status === 401) {
        showCartMessage(
            'Please log in before adding products to your cart.',
            'error'
        );
        return;
    }

    if (response.status === 201) {
        showCartMessage(
            'Product added to cart successfully!',
            'success'
        );
        return;
    }

    if (response.status === 404) {
        showCartMessage('Product not found.', 'error');
        return;
    }

    if (response.status === 422) {
        showCartMessage(
            'Invalid quantity. Please enter a quantity of at least 1.',
            'error'
        );
        return;
    }

    showCartMessage(
        'Something went wrong. Please try again.',
        'error'
    );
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
searchButton.addEventListener('click', loadCatalogProducts);

// Search when pressing Enter
searchInput.addEventListener('keydown', function(event) {
    if (event.key === 'Enter') {
        loadCatalogProducts();
    }
});

// Filter products when category changes
categoryFilter.addEventListener('change', loadCatalogProducts);

// Handle product buttons
productsGrid.addEventListener('click', function(event) {

    // View product details
    if (event.target.classList.contains('details-button')) {
        const productId = event.target.dataset.id;
        loadProductDetails(productId);
    }

    // Add product to cart
    if (event.target.classList.contains('add-to-cart-button')) {
        const productId = event.target.dataset.id;

        const quantityInput = productsGrid.querySelector(
            `.quantity-input[data-id="${productId}"]`
        );

        const quantity = Number(quantityInput.value);

        addToCart(productId, quantity);
    }
});

// Back button
backButton.addEventListener('click', backToProducts);

// Start the catalog
async function initializeCatalog() {
    await loadCategories();
    await loadCatalogProducts();
}

initializeCatalog();
