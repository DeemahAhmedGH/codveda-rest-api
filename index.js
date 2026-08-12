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

// ====================
// MONGODB CONNECTION
// ====================

mongoose.connect("mongodb://127.0.0.1:27017/codveda")
    .then(() => console.log("MongoDB connected successfully"))
    .catch(err => console.log("MongoDB connection error:", err));

// ====================
// AUTHOR SCHEMA & MODEL
// ====================

const authorSchema = new mongoose.Schema(
    {
        id: {
            type: Number,
            required: [true, "Author ID is required"],
            unique: true,
            index: true
        },
        name: {
            type: String,
            required: [true, "Author name is required"],
            minlength: [2, "Author name must contain at least 2 characters"],
            trim: true
        }
    },
    {
        timestamps: true
    }
);

const Author = mongoose.model("Author", authorSchema);

// ====================
// BOOK SCHEMA & MODEL
// ====================

const bookSchema = new mongoose.Schema(
    {
        id: {
            type: Number,
            required: [true, "Book ID is required"],
            unique: true,
            index: true
        },
        title: {
            type: String,
            required: [true, "Book title is required"],
            minlength: [2, "Book title must contain at least 2 characters"],
            trim: true,
            index: true
        },
        author: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Author",
            required: false
        }
    },
    {
        timestamps: true
    }
);

// Additional index for faster author-based book searches
bookSchema.index({ author: 1 });

const Book = mongoose.model("Book", bookSchema);

// ====================
// REST API - AUTHORS
// ====================

// GET all authors
app.get("/authors", async (req, res) => {
    try {
        const authors = await Author.find().sort({ id: 1 });
        res.json(authors);
    } catch (error) {
        res.status(500).json({ message: "Error retrieving authors" });
    }
});

// POST a new author
app.post("/authors", async (req, res) => {
    try {
        const lastAuthor = await Author.findOne().sort({ id: -1 });
        const newId = lastAuthor ? lastAuthor.id + 1 : 1;

        const author = new Author({
            id: newId,
            name: req.body.name
        });

        const savedAuthor = await author.save();

        res.status(201).json(savedAuthor);
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Validation error",
                errors: error.errors
            });
        }

        if (error.code === 11000) {
            return res.status(400).json({
                message: "Author ID already exists"
            });
        }

        res.status(500).json({
            message: "Error creating author"
        });
    }
});

// ====================
// REST API - BOOKS
// ====================

// GET all books with their authors
app.get("/books", async (req, res) => {
    try {
        const books = await Book.find()
            .populate("author")
            .sort({ id: 1 });

        res.json(books);
    } catch (error) {
        res.status(500).json({
            message: "Error retrieving books"
        });
    }
});

// GET one book with its author
app.get("/books/:id", async (req, res) => {
    try {
        const id = parseInt(req.params.id);

        if (isNaN(id)) {
            return res.status(400).json({
                message: "Book ID must be a number"
            });
        }

        const book = await Book.findOne({ id })
            .populate("author");

        if (!book) {
            return res.status(404).json({
                message: "Book not found"
            });
        }

        res.json(book);
    } catch (error) {
        res.status(500).json({
            message: "Error retrieving book"
        });
    }
});

// POST a new book
app.post("/books", async (req, res) => {
    try {
        const lastBook = await Book.findOne().sort({ id: -1 });
        const newId = lastBook ? lastBook.id + 1 : 1;

        let authorId = null;

        if (req.body.authorId) {
            const author = await Author.findOne({
                id: Number(req.body.authorId)
            });

            if (!author) {
                return res.status(400).json({
                    message: "Author not found"
                });
            }

            authorId = author._id;
        }

        const newBook = new Book({
            id: newId,
            title: req.body.title,
            author: authorId
        });

        const savedBook = await newBook.save();

        const populatedBook = await Book.findById(savedBook._id)
            .populate("author");

        io.emit("bookCreated", populatedBook);

        res.status(201).json(populatedBook);
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Validation error",
                errors: error.errors
            });
        }

        res.status(500).json({
            message: "Error creating book"
        });
    }
});

// UPDATE a book
app.put("/books/:id", async (req, res) => {
    try {
        const id = parseInt(req.params.id);

        if (isNaN(id)) {
            return res.status(400).json({
                message: "Book ID must be a number"
            });
        }

        const updateData = {};

        if (req.body.title !== undefined) {
            updateData.title = req.body.title;
        }

        if (req.body.authorId !== undefined) {
            const author = await Author.findOne({
                id: Number(req.body.authorId)
            });

            if (!author) {
                return res.status(400).json({
                    message: "Author not found"
                });
            }

            updateData.author = author._id;
        }

        const book = await Book.findOneAndUpdate(
            { id },
            updateData,
            {
                new: true,
                runValidators: true
            }
        ).populate("author");

        if (!book) {
            return res.status(404).json({
                message: "Book not found"
            });
        }

        io.emit("bookUpdated", book);

        res.json(book);
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Validation error",
                errors: error.errors
            });
        }

        res.status(500).json({
            message: "Error updating book"
        });
    }
});

// DELETE a book
app.delete("/books/:id", async (req, res) => {
    try {
        const id = parseInt(req.params.id);

        if (isNaN(id)) {
            return res.status(400).json({
                message: "Book ID must be a number"
            });
        }

        const book = await Book.findOneAndDelete({ id });

        if (!book) {
            return res.status(404).json({
                message: "Book not found"
            });
        }

        io.emit("bookDeleted", { id });

        res.json({
            message: "Book deleted successfully"
        });
    } catch (error) {
        res.status(500).json({
            message: "Error deleting book"
        });
    }
});

// ====================
// GRAPHQL
// ====================

const AuthorType = new GraphQLObjectType({
    name: "Author",
    fields: {
        id: {
            type: GraphQLInt
        },
        name: {
            type: GraphQLString
        }
    }
});

const BookType = new GraphQLObjectType({
    name: "Book",
    fields: {
        id: {
            type: GraphQLInt
        },
        title: {
            type: GraphQLString
        },
        author: {
            type: AuthorType,
            resolve: async (book) => {
                if (!book.author) {
                    return null;
                }

                return await Author.findById(book.author);
            }
        }
    }
});

// ====================
// GRAPHQL QUERIES
// ====================

const RootQuery = new GraphQLObjectType({
    name: "Query",
    fields: {

        books: {
            type: new GraphQLList(BookType),
            resolve: async () => {
                return await Book.find();
            }
        },

        book: {
            type: BookType,
            args: {
                id: {
                    type: new GraphQLNonNull(GraphQLInt)
                }
            },
            resolve: async (_, args) => {
                return await Book.findOne({
                    id: args.id
                });
            }
        },

        authors: {
            type: new GraphQLList(AuthorType),
            resolve: async () => {
                return await Author.find();
            }
        }
    }
});

// ====================
// GRAPHQL MUTATIONS
// ====================

const RootMutation = new GraphQLObjectType({
    name: "Mutation",
    fields: {

        createBook: {
            type: BookType,
            args: {
                title: {
                    type: new GraphQLNonNull(GraphQLString)
                },
                authorId: {
                    type: GraphQLInt
                }
            },
            resolve: async (_, args) => {

                const lastBook = await Book.findOne().sort({
                    id: -1
                });

                const newId = lastBook ? lastBook.id + 1 : 1;

                let authorObjectId = null;

                if (args.authorId) {
                    const author = await Author.findOne({
                        id: args.authorId
                    });

                    if (!author) {
                        throw new Error("Author not found");
                    }

                    authorObjectId = author._id;
                }

                const book = new Book({
                    id: newId,
                    title: args.title,
                    author: authorObjectId
                });

                const savedBook = await book.save();

                io.emit("bookCreated", savedBook);

                return savedBook;
            }
        },

        updateBook: {
            type: BookType,
            args: {
                id: {
                    type: new GraphQLNonNull(GraphQLInt)
                },
                title: {
                    type: new GraphQLNonNull(GraphQLString)
                },
                authorId: {
                    type: GraphQLInt
                }
            },
            resolve: async (_, args) => {

                const updateData = {
                    title: args.title
                };

                if (args.authorId) {
                    const author = await Author.findOne({
                        id: args.authorId
                    });

                    if (!author) {
                        throw new Error("Author not found");
                    }

                    updateData.author = author._id;
                }

                const book = await Book.findOneAndUpdate(
                    { id: args.id },
                    updateData,
                    {
                        new: true,
                        runValidators: true
                    }
                );

                if (book) {
                    io.emit("bookUpdated", book);
                }

                return book;
            }
        },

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

                io.emit("bookDeleted", {
                    id: args.id
                });

                return "Book deleted successfully";
            }
        },

        createAuthor: {
            type: AuthorType,
            args: {
                name: {
                    type: new GraphQLNonNull(GraphQLString)
                }
            },
            resolve: async (_, args) => {

                const lastAuthor = await Author.findOne().sort({
                    id: -1
                });

                const newId = lastAuthor ? lastAuthor.id + 1 : 1;

                const author = new Author({
                    id: newId,
                    name: args.name
                });

                return await author.save();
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