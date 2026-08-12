const express = require("express");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");
const { graphqlHTTP } = require("express-graphql");
const {
    GraphQLSchema,
    GraphQLObjectType,
    GraphQLInt,
    GraphQLString,
    GraphQLList,
    GraphQLNonNull
} = require("graphql");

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

// ====================
// REST API
// ====================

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

        io.emit("bookDeleted", { id: id });

        res.json({ message: "Book deleted successfully" });
    } catch (error) {
        res.status(500).json({ message: "Error deleting book" });
    }
});

// ====================
// GRAPHQL
// ====================

// Book GraphQL Type
const BookType = new GraphQLObjectType({
    name: "Book",
    fields: {
        id: {
            type: GraphQLInt
        },
        title: {
            type: GraphQLString
        }
    }
});

// GraphQL Queries
const RootQuery = new GraphQLObjectType({
    name: "Query",
    fields: {

        // Get all books
        books: {
            type: new GraphQLList(BookType),
            resolve: async () => {
                return await Book.find();
            }
        },

        // Get one book
        book: {
            type: BookType,
            args: {
                id: {
                    type: new GraphQLNonNull(GraphQLInt)
                }
            },
            resolve: async (_, args) => {
                return await Book.findOne({ id: args.id });
            }
        }
    }
});

// GraphQL Mutations
const RootMutation = new GraphQLObjectType({
    name: "Mutation",
    fields: {

        // Create a book
        createBook: {
            type: BookType,
            args: {
                title: {
                    type: new GraphQLNonNull(GraphQLString)
                }
            },
            resolve: async (_, args) => {

                const lastBook = await Book.findOne().sort({ id: -1 });
                const newId = lastBook ? lastBook.id + 1 : 1;

                const book = new Book({
                    id: newId,
                    title: args.title
                });

                const savedBook = await book.save();

                io.emit("bookCreated", savedBook);

                return savedBook;
            }
        },

        // Update a book
        updateBook: {
            type: BookType,
            args: {
                id: {
                    type: new GraphQLNonNull(GraphQLInt)
                },
                title: {
                    type: new GraphQLNonNull(GraphQLString)
                }
            },
            resolve: async (_, args) => {

                const book = await Book.findOneAndUpdate(
                    { id: args.id },
                    { title: args.title },
                    { new: true }
                );

                if (book) {
                    io.emit("bookUpdated", book);
                }

                return book;
            }
        },

        // Delete a book
        deleteBook: {
            type: GraphQLString,
            args: {
                id: {
                    type: new GraphQLNonNull(GraphQLInt)
                }
            },
            resolve: async (_, args) => {

                const book = await Book.findOneAndDelete({
                    id: args.id
                });

                if (!book) {
                    return "Book not found";
                }

                io.emit("bookDeleted", { id: args.id });

                return "Book deleted successfully";
            }
        }
    }
});

// Create GraphQL schema
const schema = new GraphQLSchema({
    query: RootQuery,
    mutation: RootMutation
});

// GraphQL endpoint
app.use(
    "/graphql",
    graphqlHTTP({
        schema: schema,
        graphiql: true
    })
);

// ====================
// SOCKET.IO
// ====================

io.on("connection", (socket) => {
    console.log("A client connected:", socket.id);

    socket.on("sendMessage", (message) => {
        console.log("Message received:", message);

        io.emit("receiveMessage", message);
    });

    socket.on("disconnect", () => {
        console.log("A client disconnected:", socket.id);
    });
});

// ====================
// START SERVER
// ====================

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});