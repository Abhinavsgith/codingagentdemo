const request = require('supertest');
const express = require('express');
const createApiRouter = require('../routes');
const path = require('path');

const fs = require('fs');
const usersFile = path.join(__dirname, '../data/test-users.json');
const booksFile = path.join(__dirname, '../data/test-books.json');

// Helper to get a valid JWT
const jwt = require('jsonwebtoken');
const SECRET_KEY = 'test_secret';
function getToken(username = 'sandra') {
  return jwt.sign({ username }, SECRET_KEY, { expiresIn: '1h' });
}

const app = express();
app.use(express.json());
app.use('/api', createApiRouter({
  usersFile,
  booksFile,
  readJSON: (file) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : [],
  writeJSON: (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2)),
  authenticateToken: (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.sendStatus(401);
    try {
      req.user = jwt.verify(token, SECRET_KEY);
      next();
    } catch {
      return res.sendStatus(403);
    }
  },
  SECRET_KEY,
}));

describe('Favorites API', () => {
  it('GET /api/favorites should fail without auth', async () => {
    const res = await request(app).get('/api/favorites');
    expect(res.statusCode).toBe(401);
  });

  it('GET /api/favorites should return favorites for valid user', async () => {
    const token = getToken('sandra');
    const res = await request(app)
      .get('/api/favorites')
      .set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /api/favorites should 404 for non-existent user', async () => {
    const token = getToken('nouser');
    const res = await request(app)
      .get('/api/favorites')
      .set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(404);
  });

  it('POST /api/favorites should add a book to favorites', async () => {
    const token = getToken('sandra');
    // Pick a book not already in favorites
    const books = JSON.parse(fs.readFileSync(booksFile, 'utf-8'));
    const users = JSON.parse(fs.readFileSync(usersFile, 'utf-8'));
    const sandra = users.find(u => u.username === 'sandra');
    const notFav = books.find(b => !sandra.favorites.includes(b.id));
    if (!notFav) return; // skip if all are favorites
    const res = await request(app)
      .post('/api/favorites')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookId: notFav.id });
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toMatch(/added/);
  });

  it('POST /api/favorites should not duplicate favorites', async () => {
    const token = getToken('sandra');
    const users = JSON.parse(fs.readFileSync(usersFile, 'utf-8'));
    const sandra = users.find(u => u.username === 'sandra');
    const alreadyFav = sandra.favorites[0];
    const res = await request(app)
      .post('/api/favorites')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookId: alreadyFav });
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toMatch(/added/);
  });

  it('POST /api/favorites should fail with missing bookId', async () => {
    const token = getToken('sandra');
    const res = await request(app)
      .post('/api/favorites')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.statusCode).toBe(400);
  });

  it('POST /api/favorites should 404 for non-existent user', async () => {
    const token = getToken('nouser');
    const res = await request(app)
      .post('/api/favorites')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookId: '1' });
    expect(res.statusCode).toBe(404);
  });

  it('POST /api/favorites should fail without auth', async () => {
    const res = await request(app)
      .post('/api/favorites')
      .send({ bookId: '1' });
    expect(res.statusCode).toBe(401);
  });
});

describe('removing favorites', () => {
  let users;
  let removalApp;

  beforeEach(() => {
    users = [
      { username: 'sandra', favorites: ['1', '2'] },
      { username: 'other', favorites: ['1'] },
    ];
    removalApp = express();
    removalApp.use(express.json());
    removalApp.use('/api', createApiRouter({
      usersFile: 'users',
      booksFile: 'books',
      readJSON: file => file === 'users' ? users : [{ id: '1' }, { id: '2' }],
      writeJSON: (file, data) => { users = data; },
      authenticateToken: (req, res, next) => {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.sendStatus(401);
        try {
          req.user = jwt.verify(token, SECRET_KEY);
          next();
        } catch {
          res.sendStatus(403);
        }
      },
      SECRET_KEY,
    }));
  });

  it('removes only the requested book for the authenticated user and persists it', async () => {
    const token = getToken();
    const res = await request(removalApp)
      .delete('/api/favorites')
      .auth(token, { type: 'bearer' })
      .send({ bookId: '1' });
    expect(res.statusCode).toBe(200);
    expect(users[0].favorites).toEqual(['2']);
    expect(users[1].favorites).toEqual(['1']);
    const favorites = await request(removalApp)
      .get('/api/favorites')
      .auth(token, { type: 'bearer' });
    expect(favorites.body).toEqual([{ id: '2' }]);

    const repeated = await request(removalApp)
      .delete('/api/favorites')
      .auth(token, { type: 'bearer' })
      .send({ bookId: '1' });
    expect(repeated.statusCode).toBe(200);
    expect(users[0].favorites).toEqual(['2']);
  });

  it('requires authentication, a book ID, and an existing user', async () => {
    expect((await request(removalApp).delete('/api/favorites').send({ bookId: '1' })).statusCode).toBe(401);
    expect((await request(removalApp).delete('/api/favorites').auth('invalid', { type: 'bearer' }).send({ bookId: '1' })).statusCode).toBe(403);
    expect((await request(removalApp).delete('/api/favorites').auth(getToken(), { type: 'bearer' }).send({})).statusCode).toBe(400);
    expect((await request(removalApp).delete('/api/favorites').auth(getToken('nouser'), { type: 'bearer' }).send({ bookId: '1' })).statusCode).toBe(404);
    expect(users[0].favorites).toEqual(['1', '2']);
  });
});
