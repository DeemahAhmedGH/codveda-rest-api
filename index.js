const express = require("express");

const app = express();
const PORT = 3000;

app.use(express.json());

// Sample data
let books = [
    { id: 1, title: "Harry Potter" },
    { id: 2, title: "The Hobbit" }
];

// GET all books
app.get("/books", (req, res) => {
    res.json(books);
});

// POST a new book
app.post("/books", (req, res) => {
    const newBook = {
        id: books.length + 1,
        title: req.body.title
    };

    books.push(newBook);
    res.status(201).json(newBook);
});

// UPDATE a book
app.put("/books/:id", (req, res) => {
    const id = parseInt(req.params.id);

    const book = books.find(book => book.id === id);

    if (!book) {
        return res.status(404).json({ message: "Book not found" });
    }

    book.title = req.body.title;

    res.json(book);
});

// DELETE a book
app.delete("/books/:id", (req, res) => {
    const id = parseInt(req.params.id);

    books = books.filter(book => book.id !== id);

    res.json({ message: "Book deleted successfully" });
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});