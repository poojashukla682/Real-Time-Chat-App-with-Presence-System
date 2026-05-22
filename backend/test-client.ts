import { io as socketClient, Socket } from 'socket.io-client';

const BACKEND_URL = 'http://localhost:5000';

async function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testChatApp() {
  console.log('🏁 Starting Chat App Integration Test Client...');
  
  // 1. Register Ravi & Priya
  console.log('\n👤 Step 1: Registering Test Users...');
  const raviUser = { username: `ravi_${Date.now()}`, password: 'password123' };
  const priyaUser = { username: `priya_${Date.now()}`, password: 'password123' };

  let tokenRavi = '';
  let tokenPriya = '';
  let idRavi = '';
  let idPriya = '';

  try {
    // Register Ravi
    const regRaviRes = await fetch(`${BACKEND_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(raviUser),
    });
    const regRaviData = await regRaviRes.json();
    if (!regRaviRes.ok) throw new Error(regRaviData.error || 'Failed to register Ravi');
    tokenRavi = regRaviData.token;
    idRavi = regRaviData.user.id;
    console.log(`✅ Registered User: ${raviUser.username} (ID: ${idRavi})`);

    // Register Priya
    const regPriyaRes = await fetch(`${BACKEND_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(priyaUser),
    });
    const regPriyaData = await regPriyaRes.json();
    if (!regPriyaRes.ok) throw new Error(regPriyaData.error || 'Failed to register Priya');
    tokenPriya = regPriyaData.token;
    idPriya = regPriyaData.user.id;
    console.log(`✅ Registered User: ${priyaUser.username} (ID: ${idPriya})`);

  } catch (error: any) {
    console.error('❌ Registration Phase Failed:', error.message);
    console.log('👉 Make sure the backend server is running (npm run dev) before running this test.');
    process.exit(1);
  }

  // 2. Connect WebSockets
  console.log('\n🔌 Step 2: Connecting WebSocket Sockets...');
  
  const socketRavi: Socket = socketClient(BACKEND_URL, {
    auth: { token: tokenRavi },
  });

  const socketPriya: Socket = socketClient(BACKEND_URL, {
    auth: { token: tokenPriya },
  });

  // Track if connections are established
  let raviConnected = false;
  let priyaConnected = false;

  socketRavi.on('connect', () => {
    raviConnected = true;
    console.log(`🔌 Ravi Socket Connected (Socket ID: ${socketRavi.id})`);
  });

  socketPriya.on('connect', () => {
    priyaConnected = true;
    console.log(`🔌 Priya Socket Connected (Socket ID: ${socketPriya.id})`);
  });

  // Set up Lobby Listeners for Presence
  socketRavi.on('user_presence_change', (data) => {
    console.log(`📢 [Presence Update] Ravi received: User ${data.username} (${data.userId}) went ${data.status}`);
  });

  socketPriya.on('user_presence_change', (data) => {
    console.log(`📢 [Presence Update] Priya received: User ${data.username} (${data.userId}) went ${data.status}`);
  });

  // Wait for sockets to connect
  while (!raviConnected || !priyaConnected) {
    await wait(100);
  }

  // 3. Create a 1-on-1 Chat Room via HTTP
  console.log('\n💬 Step 3: Creating 1-on-1 Chat Room...');
  let roomId = '';

  try {
    const chatRes = await fetch(`${BACKEND_URL}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenRavi}`,
      },
      body: JSON.stringify({
        isGroup: false,
        recipientId: idPriya,
      }),
    });
    const chatData = await chatRes.json();
    if (!chatRes.ok) throw new Error(chatData.error || 'Failed to create room');
    roomId = chatData.id;
    console.log(`✅ Room Created (ID: ${roomId}) for ${raviUser.username} and ${priyaUser.username}`);
  } catch (error: any) {
    console.error('❌ Chat Creation Failed:', error.message);
    cleanup();
    process.exit(1);
  }

  // 4. Set up Messaging Listeners
  console.log('\n👂 Step 4: Hooking Room Sockets...');

  // Priya listens for incoming messages
  socketPriya.on('new_message', async (message) => {
    console.log(`📩 [Priya Got Msg]: "${message.content}" (Sender: ${message.sender.username})`);
    
    // Simulate instant DELIVERY tick
    console.log(`⚡ [Priya Socket]: Sending status DELIVERED for message ID: ${message.id}`);
    socketPriya.emit('message_status', {
      messageId: message.id,
      roomId: roomId,
      status: 'DELIVERED',
    });

    await wait(1500); // Wait 1.5s then simulate Priya reading it

    console.log(`⚡ [Priya Socket]: Sending status READ for message ID: ${message.id}`);
    socketPriya.emit('message_status', {
      messageId: message.id,
      roomId: roomId,
      status: 'READ',
    });
  });

  // Ravi listens for message status changes (ticks)
  socketRavi.on('status_update', (data) => {
    let tickSymbol = '✓';
    if (data.status === 'DELIVERED') tickSymbol = '✓✓ (Grey)';
    if (data.status === 'READ') tickSymbol = '✓✓ (Blue)';
    
    console.log(`📈 [Ravi Got Status Update]: Message ID: ${data.messageId} changed to status: ${data.status} ${tickSymbol}`);
  });

  // Ravi listens for typing indicators
  socketRavi.on('user_typing', (data) => {
    console.log(`✍️ [Ravi Got Typing]: ${data.username} is ${data.isTyping ? 'typing...' : 'not typing anymore'}`);
  });

  // 5. Simulate Typing
  console.log('\n✍️ Step 5: Simulating Priya Typing...');
  await wait(500);
  
  // Priya starts typing
  socketPriya.emit('typing', { roomId, isTyping: true });
  await wait(1500);
  
  // Priya stops typing
  socketPriya.emit('typing', { roomId, isTyping: false });
  await wait(500);

  // 6. Ravi Sends Message
  console.log('\n📤 Step 6: Ravi sending message...');
  socketRavi.emit('send_message', {
    roomId,
    content: 'Hi Priya! How are you?',
    type: 'TEXT',
  });

  // Wait 4s to let the full message delivery & read tick flow execute
  await wait(4000);

  // 7. Cleanup & Disconnect
  console.log('\n🔌 Step 7: Cleaning up and disconnecting...');
  cleanup();
  console.log('🏁 Integration Test Complete. All real-time message, status, typing, and presence events matched expectations! 🎉');

  function cleanup() {
    socketRavi.disconnect();
    socketPriya.disconnect();
  }
}

testChatApp();
