import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";

const app = express();
app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "http://localhost:4321",
    methods: ["GET", "POST"]
  }
});

const rooms = new Map();

function getRoomData(room) {
  if (!rooms.has(room)) {
    rooms.set(room, {
      users: [],
      messages: []
    });
  }
  return rooms.get(room);
}

function createMessage({ username, text, type = "user" }) {
  return {
    username,
    text,
    type,
    timestamp: new Date().toISOString()
  };
}

io.on("connection", (socket) => {
  console.log("Usuario conectado:", socket.id);

  socket.on("join-room", ({ username, room }) => {
    if (!username || !room) {
      socket.emit("join-error", "Faltan datos para entrar a la sala.");
      return;
    }

    if (socket.data.room) {
      const previousRoom = socket.data.room;
      const previousData = getRoomData(previousRoom);

      previousData.users = previousData.users.filter((user) => user.id !== socket.id);

      socket.leave(previousRoom);

      const leaveMessage = createMessage({
        username: "Sistema",
        text: `${socket.data.username} ha salido de la sala.`,
        type: "system"
      });

      previousData.messages.push(leaveMessage);
      previousData.messages = previousData.messages.slice(-50);

      io.to(previousRoom).emit("system-message", leaveMessage);
      io.to(previousRoom).emit("users-in-room", previousData.users);
    }

    socket.data.username = username;
    socket.data.room = room;

    socket.join(room);

    const roomData = getRoomData(room);

    roomData.users.push({
      id: socket.id,
      username
    });

    const joinMessage = createMessage({
      username: "Sistema",
      text: `${username} ha entrado en la sala.`,
      type: "system"
    });

    roomData.messages.push(joinMessage);
    roomData.messages = roomData.messages.slice(-50);

    socket.emit("chat-history", roomData.messages);
    io.to(room).emit("system-message", joinMessage);
    io.to(room).emit("users-in-room", roomData.users);
  });

  socket.on("send-message", ({ text }) => {
    const { username, room } = socket.data;

    if (!username || !room || !text?.trim()) return;

    const roomData = getRoomData(room);

    const message = createMessage({
      username,
      text: text.trim()
    });

    roomData.messages.push(message);
    roomData.messages = roomData.messages.slice(-50);

    io.to(room).emit("new-message", message);
  });

  socket.on("typing", (isTyping) => {
    const { username, room } = socket.data;
    if (!username || !room) return;

    socket.to(room).emit("user-typing", { username, isTyping });
  });

  socket.on("disconnect", () => {
    const { username, room } = socket.data;

    if (!username || !room) {
      console.log("Usuario desconectado:", socket.id);
      return;
    }

    const roomData = getRoomData(room);

    roomData.users = roomData.users.filter((user) => user.id !== socket.id);

    const leaveMessage = createMessage({
      username: "Sistema",
      text: `${username} ha salido de la sala.`,
      type: "system"
    });

    roomData.messages.push(leaveMessage);
    roomData.messages = roomData.messages.slice(-50);

    io.to(room).emit("system-message", leaveMessage);
    io.to(room).emit("users-in-room", roomData.users);

    console.log("Usuario desconectado:", socket.id);
  });
});

app.get("/", (_req, res) => {
  res.send("Chat server running");
});

const PORT = 3001;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});