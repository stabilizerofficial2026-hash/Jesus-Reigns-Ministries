/* Daily devotions.
 * One entry is shown per day. The entry is picked by a hash of the date in
 * Asia/Manila, so every visitor sees the same devotion on a given day, and the
 * order looks random. Scripture is quoted from the King James Version (public domain).
 * To add a devotion, append an object to DEVOTIONS. Later this list can move to a database.
 */
const DEVOTIONS = [
  { t: "Walking in His Reign Every Day", ref: "Psalm 97:1 (KJV)", v: "The LORD reigneth; let the earth rejoice; let the multitude of isles be glad thereof.", b1: "True peace is not found in the absence of storms, but in the certainty of who sits on the throne.", b2: "Invite Jesus to reign over your family, your work, and your plans today, and let your gladness show.", p: "Lord Jesus, we declare that You reign over our lives, our families, and the Philippines. Give us fresh strength to serve, love, and share Your Gospel with boldness today. In Jesus' name, Amen." },
  { t: "This Is the Day", ref: "Psalm 118:24 (KJV)", v: "This is the day which the LORD hath made; we will rejoice and be glad in it.", b1: "Every morning is a gift from the Lord, even when the day looks heavy or uncertain.", b2: "Before you check your messages or your to-do list, thank God for the day He has given you.", p: "Father, thank You for this day. Help me rejoice in You, even in the ordinary moments. Amen." },
  { t: "Strength for the Weary", ref: "Isaiah 40:31 (KJV)", v: "They that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles.", b1: "Waiting on God is not wasted time; it is where strength is renewed.", b2: "If you are tired today, bring your tiredness to the Lord and ask Him to carry what you cannot.", p: "Lord, renew my strength. Help me wait on You and not faint in the work You have given me. Amen." },
  { t: "Do Not Be Anxious", ref: "Philippians 4:6 (KJV)", v: "Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.", b1: "Anxiety asks what if; prayer brings the need to God with thanksgiving.", b2: "Name the one worry on your heart today, then give it to God in prayer and thank Him before you see the answer.", p: "Lord, I bring You my worries today. Replace my anxious thoughts with Your peace. Amen." },
  { t: "Strong and Courageous", ref: "Joshua 1:9 (KJV)", v: "Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest.", b1: "God's command to be strong rests on His promise to be with us.", b2: "Whatever you face at home, at work, or in ministry today, you do not go alone.", p: "Lord, make me strong and courageous. Thank You that You go with me wherever I go. Amen." },
  { t: "Great Is Thy Faithfulness", ref: "Lamentations 3:22-23 (KJV)", v: "They are new every morning: great is thy faithfulness.", b1: "Yesterday's failures do not decide how God's love treats you today.", b2: "His compassions are new every morning, so you can begin again today.", p: "Thank You, Lord, for Your mercies that are new every morning. Help me receive them and walk in them. Amen." },
  { t: "Come and Rest", ref: "Matthew 11:28 (KJV)", v: "Come unto me, all ye that labour and are heavy laden, and I will give you rest.", b1: "Jesus does not wait for us to be strong before He invites us to Him.", b2: "Take five minutes today to stop, sit quietly, and simply come to Him.", p: "Jesus, I come to You now. Give me the rest that only You can give. Amen." },
  { t: "God's Good Plans", ref: "Jeremiah 29:11 (KJV)", v: "For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil.", b1: "Even when the path is unclear, God's thoughts toward us are thoughts of peace.", b2: "Ask Him for direction today and trust that He is working toward a good end for you.", p: "Lord, I trust Your plans for my life and my family. Lead me in peace. Amen." },
  { t: "A Very Present Help", ref: "Psalm 46:1 (KJV)", v: "God is our refuge and strength, a very present help in trouble.", b1: "God is not distant from our trouble; He is our refuge in it.", b2: "Turn to Him first when pressure rises, before you turn to anything else.", p: "Father, You are my refuge and strength. Be present with me and with everyone I love today. Amen." },
  { t: "Whatever You Do", ref: "Colossians 3:23 (KJV)", v: "And whatsoever ye do, do it heartily, as to the Lord, and not unto men.", b1: "Ordinary work becomes worship when it is offered to the Lord.", b2: "Whether you are teaching, cooking, working, or serving, do it today as unto Him.", p: "Lord, let my work today be an offering to You. Help me serve with all my heart. Amen." },
  { t: "Cast Your Care", ref: "1 Peter 5:7 (KJV)", v: "Casting all your care upon him; for he careth for you.", b1: "You are not carrying your burdens alone; God already cares for you.", b2: "Write down the care you are holding onto and hand it over to Him.", p: "Lord, I cast my cares on You, because You care for me. Amen." },
  { t: "Enter with Thanksgiving", ref: "Psalm 100:4 (KJV)", v: "Enter into his gates with thanksgiving, and into his courts with praise: be thankful unto him, and bless his name.", b1: "Thanksgiving opens the door to God's presence before we ask for anything.", b2: "Start your prayers today by naming three things you are thankful for.", p: "Thank You, Lord, for Your goodness. Let praise fill my heart today. Amen." },
  { t: "Faith in the Unseen", ref: "Hebrews 11:1 (KJV)", v: "Now faith is the substance of things hoped for, the evidence of things not seen.", b1: "Faith is confidence in what God has promised, even before we see it.", b2: "Think of one promise you are waiting on, and thank God that He is already at work.", p: "Lord, increase my faith. Help me trust You for what I cannot yet see. Amen." },
  { t: "Abiding in the Vine", ref: "John 15:5 (KJV)", v: "I am the vine, ye are the branches: He that abideth in me, and I in him, the same bringeth forth much fruit.", b1: "Fruitfulness comes from staying connected to Jesus, not from striving alone.", b2: "Spend time in His Word today and let Him shape what you produce this week.", p: "Jesus, I abide in You. Let Your life flow through me and bear fruit for Your glory. Amen." },
  { t: "Trust in the Lord", ref: "Proverbs 3:5-6 (KJV)", v: "Trust in the LORD with all thine heart; and lean not unto thine own understanding.", b1: "We do not have to understand the whole road to trust the One who walks it with us.", b2: "Lean on God's wisdom today, not just your own, and ask Him to direct your steps.", p: "Lord, I trust You with all my heart. Direct my paths today. Amen." }
];

(function renderDailyDevotion() {
  const card = document.getElementById('devotion-card');
  if (!card) return;

  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

  function render(list) {
    const now = new Date();
    // YYYYMMDD in Manila time, used as the hash input
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(now).replace(/-/g, '');
    let h = 0;
    for (const ch of key) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; }
    const d = list[h % list.length];

    set('devotion-date', new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' }).format(now));
    set('devotion-title', d.t);
    set('devotion-verse-text', '\u201C' + d.v + '\u201D');
    set('devotion-verse-ref', '\u2014 ' + d.ref);
    set('devotion-body-1', d.b1);
    set('devotion-body-2', d.b2);
    set('devotion-prayer', '\u201C' + d.p + '\u201D');
  }

  // Show the built-in list at once, so the page never waits on the network.
  render(DEVOTIONS);

  // Then switch to devotions published in the database, if they can be reached.
  if (!window.JRM_API) return;
  window.JRM_API.fetchDevotions()
    .then(function (rows) {
      if (!Array.isArray(rows) || rows.length === 0) return;
      render(rows.map(function (r) {
        return { t: r.title, ref: r.verse_ref, v: r.verse_text, b1: r.body_1, b2: r.body_2, p: r.prayer };
      }));
    })
    .catch(function () { /* keep the built-in list */ });
})();
