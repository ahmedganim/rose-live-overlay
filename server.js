const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const lib = require('tiktok-live-connector');

const Conn = lib.TikTokLiveConnection || lib.WebcastPushConnection;
const PORT = process.env.PORT || 3000;
const rawUser = (process.argv[2] || process.env.TIKTOK_USERNAME || '').trim();
const username = rawUser.replace(/^@/, '');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static('public'));

const getWho = (d) =>
  d?.nickname ||
  d?.user?.nickname ||
  d?.uniqueId ||
  d?.user?.uniqueId ||
  'مشاهد مميز';

let currentConn = null;
let retryTimer = null;

function connectLive() {
  if (!username) {
    console.log('ℹ️ لم يُحدد اسم مستخدم للبث. يمكنك فتح وضع التجربة: /#test');
    return;
  }

  if (currentConn) {
    try {
      currentConn.disconnect();
    } catch (_) {}
  }

  const conn = new Conn(username, {});
  currentConn = conn;

  conn
    .connect()
    .then((state) => {
      console.log('✅ متصل بالبث المباشر | Room:', state.roomId, '| User:', username);
      io.emit('status', { online: true, username, roomId: state.roomId });
    })
    .catch((err) => {
      console.log('❌ تعذر الاتصال بالبث:', err?.message || err);
      io.emit('status', { online: false, username });
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connectLive, 10000);
    });

  conn.on('gift', (d) => {
    const giftType = d?.giftType ?? d?.giftDetails?.giftType;
    if (giftType === 1 && !d?.repeatEnd) return;

    const gname = (
      d?.giftName ||
      d?.giftDetails?.giftName ||
      d?.extendedGiftInfo?.name ||
      ''
    )
      .toString()
      .toLowerCase();

    const count = d?.repeatCount || 1;
    const sender = getWho(d);

    console.log('🎁 هدية:', sender, '|', gname || 'هدية', 'x' + count);

    if (gname.includes('rose')) {
      io.emit('gift', {
        gift: 'rose',
        name: sender,
        count
      });
    }
  });

  conn.on('like', (d) => {
    const sender = getWho(d);
    const likeCount = d?.likeCount || 1;
    io.emit('like', {
      name: sender,
      count: likeCount
    });
  });

  conn.on('disconnected', () => {
    console.log('🔌 انقطع الاتصال بالبث، إعادة المحاولة خلال 5 ثوانٍ...');
    io.emit('status', { online: false, username });
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connectLive, 5000);
  });
}

connectLive();

server.listen(PORT, () => {
  console.log(`🌐 الخادم يعمل على المنفذ ${PORT}`);
  console.log(`🧪 رابط التجربة المحلي: http://localhost:${PORT}/#test`);
});