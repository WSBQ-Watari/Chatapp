const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});
const cors = require('cors');

app.use(cors());
app.use(express.static('public'));

const users = new Map();
const messages = new Map();

io.on('connection', (socket) => {
    console.log('✅ User connected:', socket.id);

    socket.on('register', (userData) => {
        users.set(socket.id, { ...userData, socketId: socket.id, online: true });
        console.log(`👤 ${userData.name} joined the chat`);
        io.emit('users-update', Array.from(users.values()));

        if (messages.has(userData.userId)) {
            socket.emit('load-messages', messages.get(userData.userId));
        }
    });

    socket.on('send-message', (data) => {
        const { to, message } = data;
        const sender = users.get(socket.id);

        if (!sender) return;

        const msgData = {
            id: Date.now(),
            text: message.text,
            sender: sender.userId,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            read: false,
            reactions: [],
            type: message.type || 'text'
        };

        [sender.userId, to].forEach(userId => {
            if (!messages.has(userId)) messages.set(userId, {});
            if (!messages.get(userId)[to === userId ? sender.userId : to]) {
                messages.get(userId)[to === userId ? sender.userId : to] = [];
            }
            messages.get(userId)[to === userId ? sender.userId : to].push(msgData);
        });

        const recipientSocket = Array.from(users.entries()).find(([id, user]) => user.userId === to);
        if (recipientSocket) {
            io.to(recipientSocket[0]).emit('receive-message', { from: sender.userId, message: msgData });
        }

        socket.emit('message-sent', { to, message: msgData });
    });

    socket.on('typing', (data) => {
        const recipientSocket = Array.from(users.entries()).find(([id, user]) => user.userId === data.to);
        if (recipientSocket) {
            io.to(recipientSocket[0]).emit('user-typing', { from: data.from, typing: data.typing });
        }
    });

    socket.on('mark-read', (data) => {
        const sender = users.get(socket.id);
        if (!sender) return;

        if (messages.has(sender.userId) && messages.get(sender.userId)[data.from]) {
            messages.get(sender.userId)[data.from] = messages.get(sender.userId)[data.from].map(msg => ({
                ...msg,
                read: true
            }));
        }

        const recipientSocket = Array.from(users.entries()).find(([id, user]) => user.userId === data.from);
        if (recipientSocket) {
            io.to(recipientSocket[0]).emit('messages-read', { by: sender.userId });
        }
    });

    socket.on('add-reaction', (data) => {
        const sender = users.get(socket.id);
        if (!sender) return;

        [sender.userId, data.to].forEach(userId => {
            if (messages.has(userId) && messages.get(userId)[data.to === userId ? sender.userId : data.to]) {
                messages.get(userId)[data.to === userId ? sender.userId : data.to] =
                    messages.get(userId)[data.to === userId ? sender.userId : data.to].map(msg => {
                        if (msg.id === data.messageId) {
                            const hasReaction = msg.reactions.includes(data.reaction);
                            return {
                                ...msg,
                                reactions: hasReaction
                                    ? msg.reactions.filter(r => r !== data.reaction)
                                    : [...msg.reactions, data.reaction]
                            };
                        }
                        return msg;
                    });
            }
        });

        const recipientSocket = Array.from(users.entries()).find(([id, user]) => user.userId === data.to);
        if (recipientSocket) {
            io.to(recipientSocket[0]).emit('reaction-added', data);
        }
        socket.emit('reaction-added', data);
    });

    socket.on('disconnect', () => {
        const user = users.get(socket.id);
        if (user) {
            console.log(`👋 ${user.name} left the chat`);
            users.delete(socket.id);
            io.emit('users-update', Array.from(users.values()));
        }
    });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════╗
║                                               ║
║   🚀 CHAT SERVER IS RUNNING!                 ║
║                                               ║
║   📱 Local:    http://localhost:${PORT}         ║
║                                               ║
║   💡 Share with friends on same WiFi:        ║
║      http://YOUR_IP_ADDRESS:${PORT}             ║
║                                               ║
║   ⚡ Press Ctrl+C to stop                     ║
║                                               ║
╚═══════════════════════════════════════════════╝
  `);
});