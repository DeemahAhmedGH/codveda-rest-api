const express = require("express");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const PORT = 3000;

// Create HTTP server
const server = http.createServer(app);

// Create Socket.io server
const io = new Server(server, {
    cors: {
        origin: "*"
    }
});

app.use(express.json());

// Connect to MongoDB
mongoose.connect("mongodb://127.0.0.1:27017/codveda")
    .then(() => console.log("MongoDB connected successfully"))
    .catch(err => console.log("MongoDB connection error:", err));

// Book Schema
const bookSchema = new mongoose.Schema({
    id: {
        type: Number,
        required: true,
        unique: true
    },
    title: {
        type: String,
        required: true
    }
});

// Book Model
const Book = mongoose.model("Book", bookSchema);

// GET all books
app.get("/books", async (req, res) => {
    try {
        const books = await Book.find();
        res.json(books);
    } catch (error) {
        res.status(500).json({ message: "Error retrieving books" });
    }
});

// GET one book
app.get("/books/:id", async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const book = await Book.findOne({ id: id });

        if (!book) {
            return res.status(404).json({ message: "Book not found" });
        }

        res.json(book);
    } catch (error) {
        res.status(500).json({ message: "Error retrieving book" });
    }
});

// POST a new book
app.post("/books", async (req, res) => {
    try {
        const lastBook = await Book.findOne().sort({ id: -1 });
        const newId = lastBook ? lastBook.id + 1 : 1;

        const newBook = new Book({
            id: newId,
            title: req.body.title
        });

        await newBook.save();

        // Notify all connected clients
        io.emit("bookCreated", newBook);

        res.status(201).json(newBook);
    } catch (error) {
        res.status(500).json({ message: "Error creating book" });
    }
});

// UPDATE a book
app.put("/books/:id", async (req, res) => {
    try {
        const id = parseInt(req.params.id);

        const book = await Book.findOneAndUpdate(
            { id: id },
            { title: req.body.title },
            { new: true }
        );

        if (!book) {
            return res.status(404).json({ message: "Book not found" });
        }

        // Notify all connected clients
        io.emit("bookUpdated", book);

        res.json(book);
    } catch (error) {
        res.status(500).json({ message: "Error updating book" });
    }
});

// DELETE a book
app.delete("/books/:id", async (req, res) => {
    try {
        const id = parseInt(req.params.id);

        const book = await Book.findOneAndDelete({ id: id });

        if (!book) {
            return res.status(404).json({ message: "Book not found" });
        }

        // Notify all connected clients
        io.emit("bookDeleted", { id: id });

        res.json({ message: "Book deleted successfully" });
    } catch (error) {
        res.status(500).json({ message: "Error deleting book" });
    }
});

// Socket.io connection
io.on("connection", (socket) => {
    console.log("A client connected:", socket.id);

    socket.on("sendMessage", (message) => {
        console.log("Message received:", message);

        // Send message to all connected clients
        io.emit("receiveMessage", message);
    });

    socket.on("disconnect", () => {
        console.log("A client disconnected:", socket.id);
    });
});

// Start server
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});