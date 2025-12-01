// main.js
import { Command } from 'commander';
import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import bodyParser from 'body-parser';
import { fileURLToPath } from 'url';
import swaggerUi from 'swagger-ui-express';
import swaggerJSDoc from 'swagger-jsdoc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- 1. Параметри командного рядка ---
const program = new Command();
program
  .requiredOption('-h, --host <host>', 'Server host')
  .requiredOption('-p, --port <port>', 'Server port')
  .requiredOption('-c, --cache <path>', 'Cache directory path');
program.parse(process.argv);

const { host, port, cache } = program.opts();

// --- 2. Перевірка та створення директорії кешу ---
const cacheDir = path.resolve(cache);
if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
  console.log(`✅ Created cache directory: ${cacheDir}`);
}

// --- 3. Налаштування Express ---
const app = express();
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));


// --- 4. Завантаження фото через Multer ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, cacheDir),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const upload = multer({ storage });

// --- 5. Локальна база даних у пам’яті ---
let inventory = [];
let nextId = 1;

// --- 6. Swagger-документація ---
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Inventory Service API',
      version: '1.0.0',
      description: 'API для лабораторної роботи №6: сервіс інвентаризації',
    },
    servers: [{ url: `http://${host}:${port}` }],
  },
  apis: ['./main.js'],
};

const swaggerSpec = swaggerJSDoc(swaggerOptions);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нового пристрою
 *     consumes:
 *       - multipart/form-data
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *                 description: Назва пристрою
 *               description:
 *                 type: string
 *                 description: Опис пристрою
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: Фото пристрою
 *     responses:
 *       201:
 *         description: Пристрій зареєстровано
 *       400:
 *         description: Не задано ім’я пристрою
 */
app.post('/register', upload.single('photo'), (req, res) => {
  const { inventory_name, description } = req.body;
  if (!inventory_name) {
    return res.status(400).json({ error: 'Inventory name is required' });
  }

  const item = {
    id: nextId++,
    name: inventory_name,
    description: description || '',
    photo: req.file ? req.file.filename : null
  };

  inventory.push(item);
  res.status(201).json(item);
});

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Отримання списку всіх інвентаризованих речей
 *     responses:
 *       200:
 *         description: Успіх
 */
app.get('/inventory', (req, res) => {
  const result = inventory.map(item => ({
    id: item.id,
    name: item.name,
    description: item.description,
    photoUrl: item.photo ? `/inventory/${item.id}/photo` : null
  }));
  res.json(result);
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Отримання інформації про конкретну річ
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Знайдено
 *       404:
 *         description: Не знайдено
 */
app.get('/inventory/:id', (req, res) => {
  const item = inventory.find(i => i.id === parseInt(req.params.id));
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json({
    ...item,
    photoUrl: item.photo ? `/inventory/${item.id}/photo` : null
  });
});

/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: Оновлення імені або опису речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: Оновлено
 *       404:
 *         description: Не знайдено
 */
app.put('/inventory/:id', (req, res) => {
  const item = inventory.find(i => i.id === parseInt(req.params.id));
  if (!item) return res.status(404).json({ error: 'Not found' });

  const { name, description } = req.body;
  if (name) item.name = name;
  if (description) item.description = description;
  res.json(item);
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримання фото речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Фото отримано
 *       404:
 *         description: Фото або річ не знайдені
 */

app.get('/inventory/:id/photo', (req, res) => {
  const item = inventory.find(i => i.id === parseInt(req.params.id));
  if (!item || !item.photo) return res.status(404).json({ error: 'Photo not found' });

  const photoPath = path.join(cacheDir, item.photo);
  res.setHeader('Content-Type', 'image/jpeg');
  res.sendFile(photoPath);
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: Оновлення фото речі
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: Нове фото
 *     responses:
 *       200:
 *         description: Фото оновлено
 *       404:
 *         description: Річ не знайдена
 */

app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const item = inventory.find(i => i.id === parseInt(req.params.id));
  if (!item) return res.status(404).json({ error: 'Not found' });

  if (req.file) item.photo = req.file.filename;
  res.json(item);
});

/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: Видалення речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Видалено
 *       404:
 *         description: Не знайдено
 */
app.delete('/inventory/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const index = inventory.findIndex(i => i.id === id);
  if (index === -1) return res.status(404).json({ error: 'Not found' });

  inventory.splice(index, 1);
  res.json({ message: 'Item deleted' });
});

/**
 * @swagger
 * /search:
 *   post:
 *     summary: Пошук речі за ID
 *     consumes:
 *       - application/x-www-form-urlencoded
 *     requestBody:
 *       required: true
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *                 description: ID речі
 *               has_photo:
 *                 type: boolean
 *                 description: Додати посилання на фото
 *     responses:
 *       200:
 *         description: Результат пошуку
 *       404:
 *         description: Не знайдено
 */

app.post('/search', (req, res) => {
  const { id, has_photo } = req.body;
  const item = inventory.find(i => i.id === parseInt(id));
  if (!item) return res.status(404).json({ error: 'Not found' });

  let description = item.description;
  if (has_photo && item.photo) {
    description += `\nPhoto: /inventory/${item.id}/photo`;
  }

  res.json({
    id: item.id,
    name: item.name,
    description
  });
});

// --- HTML-форми ---
app.get('/RegisterForm.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'RegisterForm.html'));
});

app.get('/SearchForm.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'SearchForm.html'));
});

// --- Обробка неправильних методів ---
app.use((req, res) => {
  res.status(405).json({ error: 'Method Not Allowed' });
});

// --- Запуск сервера ---
app.listen(port, host, () => {
  console.log(`🚀 Inventory service running at http://${host}:${port}/`);
  console.log(`📁 Cache directory: ${cacheDir}`);
  console.log(`📘 Swagger docs available at http://${host}:${port}/docs`);
});
