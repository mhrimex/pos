require('dotenv').config();
const express = require('express');
const cors = require('cors');
const sql = require('mssql');

const app = express();
app.use(cors());
app.use(express.json());

// SQL Server connection config
const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASS || '',
  server: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'supermarket_pos',
  options: {
    trustServerCertificate: true,
    enableArithAbort: true,
  },
};

sql.connect(dbConfig).then(pool => {
  if (!pool) throw new Error('No SQL Server pool');
  console.log('Connected to SQL Server database');
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

  // --- ROUTES ---
  app.get('/', (req, res) => res.send('POS Backend Running with SQL Server'));

  // --- PRODUCTS ---
  app.get('/api/products', async (req, res) => {
    try {
      const result = await pool.request().query('SELECT * FROM products');
      res.json(result.recordset);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- SALES ---
  app.get('/api/sales', async (req, res) => {
    try {
      const result = await pool.request().query('SELECT * FROM sales ORDER BY id DESC');
      res.json(result.recordset);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/sales', async (req, res) => {
    const { items, total } = req.body;
    if (!Array.isArray(items) || typeof total !== 'number') {
      return res.status(400).json({ error: 'Invalid sale data' });
    }
    try {
      const saleResult = await pool.request()
        .input('total', sql.Decimal(10,2), total)
        .query('INSERT INTO sales (date, total) VALUES (GETDATE(), @total); SELECT SCOPE_IDENTITY() AS saleId;');
      const saleId = saleResult.recordset[0].saleId;
      // Insert sale_items and update stock
      for (const item of items) {
        await pool.request()
          .input('sale_id', sql.Int, saleId)
          .input('product_id', sql.Int, item.id)
          .input('quantity', sql.Int, item.quantity)
          .input('price', sql.Decimal(10,2), item.price)
          .query('INSERT INTO sale_items (sale_id, product_id, quantity, price) VALUES (@sale_id, @product_id, @quantity, @price)');
        await pool.request()
          .input('quantity', sql.Int, item.quantity)
          .input('id', sql.Int, item.id)
          .query('UPDATE products SET stock = stock - @quantity WHERE id = @id');
      }
      res.json({ saleId });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- USERS (for login, demo only) ---
  app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    try {
      const result = await pool.request()
        .input('username', sql.NVarChar(50), username)
        .input('password', sql.NVarChar(100), password)
        .query('SELECT * FROM users WHERE username = @username AND password = @password');
      if (result.recordset.length === 0) return res.status(401).json({ error: 'Invalid credentials' });
      const user = result.recordset[0];
      res.json({ id: user.id, name: user.name, username: user.username });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

}).catch(err => {
  console.error('SQL Server connection error:', err);
  process.exit(1);
});

// --- PRODUCTS ---
app.get('/api/products', (req, res) => {
  db.query('SELECT * FROM products', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// --- SALES ---
app.get('/api/sales', (req, res) => {
  db.query('SELECT * FROM sales ORDER BY id DESC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/sales', (req, res) => {
  const { items, total } = req.body;
  if (!Array.isArray(items) || typeof total !== 'number') {
    return res.status(400).json({ error: 'Invalid sale data' });
  }
  db.query('INSERT INTO sales (date, total) VALUES (NOW(), ?)', [total], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    const saleId = result.insertId;
    // Insert sale_items and update stock
    const saleItems = items.map(item => [saleId, item.id, item.quantity, item.price]);
    db.query('INSERT INTO sale_items (sale_id, product_id, quantity, price) VALUES ?', [saleItems], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      // Update stock
      items.forEach(item => {
        db.query('UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantity, item.id]);
      });
      res.json({ saleId });
    });
  });
});

// --- USERS (for login, demo only) ---
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  db.query('SELECT * FROM users WHERE username = ? AND password = ?', [username, password], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length === 0) return res.status(401).json({ error: 'Invalid credentials' });
    res.json({ id: results[0].id, name: results[0].name, username: results[0].username });
  });
});
