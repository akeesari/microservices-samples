import { useEffect, useState } from 'react'
import { accessToken, currentUser, signIn, signOut, startAuth } from './auth.js'

const formatPrice = (price) => price.toFixed(2)

function ProductList({ products, onAdd }) {
  return (
    <ul className="products">
      {products.map((product) => (
        <li key={product.id} className="product">
          <h3>{product.name}</h3>
          <p>{product.description}</p>
          <div className="product-footer">
            <span className="price">{formatPrice(product.price)}</span>
            <button type="button" onClick={() => onAdd(product.id)}>
              Add to cart
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Cart({ lines, onAdd, onRemove, onPlaceOrder, placing, result, signedIn }) {
  const total = lines.reduce((sum, line) => sum + line.price * line.quantity, 0)

  return (
    <aside className="cart">
      <h2>Your cart</h2>
      {lines.length === 0 ? (
        <p>Your cart is empty.</p>
      ) : (
        <ul>
          {lines.map((line) => (
            <li key={line.id}>
              <span>{line.name}</span>
              <span className="quantity">
                <button type="button" onClick={() => onRemove(line.id)} aria-label={`Remove one ${line.name}`}>
                  -
                </button>
                {line.quantity}
                <button type="button" onClick={() => onAdd(line.id)} aria-label={`Add one ${line.name}`}>
                  +
                </button>
              </span>
              <span>{formatPrice(line.price * line.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="total">Total: {formatPrice(total)}</p>
      {signedIn ? (
        <button type="button" onClick={onPlaceOrder} disabled={lines.length === 0 || placing}>
          {placing ? 'Placing order...' : 'Place order'}
        </button>
      ) : (
        // Browsing is open to everyone; placing an order needs a signed-in customer (Chapter-16)
        <button type="button" onClick={signIn} disabled={lines.length === 0}>
          Sign in to place your order
        </button>
      )}
      {result && (
        <p className={result.ok ? 'message' : 'message error'} role={result.ok ? 'status' : 'alert'}>
          {result.text}
        </p>
      )}
    </aside>
  )
}

// Turns the Order API's answer into a message for the customer.
// Errors arrive as problem details (RFC 9457), for example { status: 422, productId: 9 }.
async function orderResult(response) {
  if (response.status === 201) {
    const order = await response.json()
    return { ok: true, text: `Thank you! Order ${order.id} is placed. Total: ${formatPrice(order.total)}` }
  }
  if (response.status === 401) {
    return { ok: false, text: 'Your sign-in has expired. Sign in again to place your order.' }
  }
  if (response.status === 422) {
    return { ok: false, text: 'A product in your cart is no longer sold. Remove it and try again.' }
  }
  if (response.status === 503 || response.status === 502 || response.status === 504) {
    return { ok: false, text: 'We cannot take orders right now. Your cart is kept; please try again in a moment.' }
  }
  return { ok: false, text: `Your order could not be placed (HTTP ${response.status}).` }
}

// The signed-in customer's own orders, from GET /api/orders/ (Chapter-16)
function MyOrders({ orders }) {
  return (
    <section className="orders">
      <h2>Your orders</h2>
      {orders.length === 0 ? (
        <p>You have no orders yet.</p>
      ) : (
        <ul>
          {orders.map((order) => (
            <li key={order.id}>
              <span>{new Date(order.createdAt).toLocaleString()}</span>
              <span>{order.items.reduce((sum, item) => sum + item.quantity, 0)} items</span>
              <span className="price">{formatPrice(order.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// The cart survives the round trip to Keycloak's sign-in page in sessionStorage,
// which this browser tab keeps until it is closed. It holds only product ids and
// quantities, nothing secret.
function loadCart() {
  try {
    return JSON.parse(sessionStorage.getItem('cart')) ?? {}
  } catch {
    return {}
  }
}

// Calls the Order API as the signed-in customer: the access token goes in the
// Authorization header, and the gateway passes it on to the Order API unchanged.
async function callOrders(method, body) {
  const token = await accessToken()
  return fetch('/api/orders/', {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
}

function App() {
  const [products, setProducts] = useState([])
  const [error, setError] = useState(null)
  // The cart maps a product id to a quantity, for example { 1: 2 }
  const [cart, setCart] = useState(loadCart)
  const [placing, setPlacing] = useState(false)
  // The outcome of the last order: { ok, text }
  const [result, setResult] = useState(null)
  // The signed-in customer, or null; undefined until keycloak-js has checked
  const [user, setUser] = useState(undefined)
  const [orders, setOrders] = useState([])

  useEffect(() => {
    try {
      sessionStorage.setItem('cart', JSON.stringify(cart))
    } catch {
      // Storage blocked: the cart just doesn't survive a reload
    }
  }, [cart])

  // Ask Keycloak (silently) whether the customer is already signed in
  useEffect(() => {
    startAuth().then(() => setUser(currentUser()))
  }, [])

  async function loadOrders() {
    const response = await callOrders('GET')
    if (response.ok) setOrders(await response.json())
  }

  useEffect(() => {
    if (user) loadOrders().catch(() => {})
  }, [user])

  useEffect(() => {
    let ignore = false
    // The Product API, on the site's own origin: in the store, the API gateway
    // routes /api/ to the services; with `npm run dev`, Vite forwards it to the gateway (Chapter-15)
    fetch('/api/products/')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then((data) => {
        if (!ignore) setProducts(data)
      })
      .catch((err) => {
        if (!ignore) setError(err.message)
      })
    return () => {
      ignore = true
    }
  }, [])

  function addToCart(id) {
    setCart((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }))
  }

  function removeFromCart(id) {
    setCart((current) => {
      const { [id]: quantity, ...rest } = current
      return quantity > 1 ? { ...current, [id]: quantity - 1 } : rest
    })
  }

  // Sends the cart to the Order API. The Order API looks up the names and
  // prices itself; the browser sends only product ids and quantities.
  async function placeOrder() {
    setPlacing(true)
    setResult(null)
    try {
      const items = Object.entries(cart).map(([id, quantity]) => ({ productId: Number(id), quantity }))
      const response = await callOrders('POST', { items })
      setResult(await orderResult(response))
      if (response.ok) {
        setCart({})
        await loadOrders()
      }
    } catch {
      setResult({ ok: false, text: 'We could not reach the store. Check your connection and try again.' })
    } finally {
      setPlacing(false)
    }
  }

  const cartLines = products
    .filter((product) => cart[product.id])
    .map((product) => ({ ...product, quantity: cart[product.id] }))

  return (
    <>
      <header>
        <h1>Store</h1>
        {user && (
          <div className="account">
            <span>Signed in as {user.name}</span>
            <button type="button" onClick={signOut}>Sign out</button>
          </div>
        )}
        {user === null && (
          <div className="account">
            <button type="button" onClick={signIn}>Sign in</button>
          </div>
        )}
      </header>
      <main>
        <section>
          <h2>Products</h2>
          {error && (
            <p className="message error" role="alert">
              The products could not be loaded ({error}). Please try again in a moment.
            </p>
          )}
          <ProductList products={products} onAdd={addToCart} />
          {user && <MyOrders orders={orders} />}
        </section>
        <Cart
          lines={cartLines}
          onAdd={addToCart}
          onRemove={removeFromCart}
          onPlaceOrder={placeOrder}
          placing={placing}
          result={result}
          signedIn={Boolean(user)}
        />
      </main>
    </>
  )
}

export default App
