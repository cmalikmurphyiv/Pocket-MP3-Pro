(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const a = $('audio');

  let db;
  let tracks = [];
  let current = null;
  let url = null;
  let shuffle = false;
  let repeat = 'all';
  let timer = null;

  const msg = s => $('status').textContent = s;

  const tx = n =>
    Number.isFinite(n)
      ? `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`
      : '0:00';

  // ==========================================
  // DATABASE INITIALIZATION
  // ==========================================

  const request = indexedDB.open('pocket-mp3-pro', 1);

  request.onupgradeneeded = () => {
    request.result.createObjectStore('tracks', {
      keyPath: 'id',
      autoIncrement: true
    });
  };

  request.onerror = () => {
    msg('Device storage unavailable. Try Safari with storage enabled.');
  };

  request.onsuccess = () => {
    db = request.result;
    refresh();
  };

  function store(mode) {
    return db.transaction('tracks', mode).objectStore('tracks');
  }

  // ==========================================
  // LIBRARY MANAGEMENT
  // ==========================================

  function refresh() {
    const r = store('readonly').getAll();

    r.onsuccess = () => {
      tracks = r.result;
      render();
      updateFav();
    };

    r.onerror = () => {
      msg('Unable to read library');
    };
  }

  function render() {
    const list = $('list');

    list.replaceChildren();

    const q = $('search').value.toLowerCase();

    let visible = tracks.filter(
      t =>
        t.name.toLowerCase().includes(q) &&
        (!$('onlyfav').checked || t.fav)
    );

    $('count').textContent =
      `${visible.length} of ${tracks.length} tracks`;

    visible.forEach(t => {
      const row = document.createElement('div');
      row.className = 'song';

      // Play button
      const play = document.createElement('button');

      play.textContent = t.name;
      play.className = t.id === current ? 'active' : '';

      play.onclick = () => load(t.id, true);

      // Favorite button
      const heart = document.createElement('button');

      heart.textContent = t.fav ? '♥' : '♡';

      heart.setAttribute(
        'aria-label',
        'Toggle favorite ' + t.name
      );

      heart.onclick = () => {
        save({
          ...t,
          fav: !t.fav
        });
      };

      // Delete button
      const del = document.createElement('button');

      del.textContent = '✕';

      del.setAttribute(
        'aria-label',
        'Delete ' + t.name
      );

      del.onclick = () => {
        if (!confirm('Remove ' + t.name + ' from this app?')) {
          return;
        }

        if (current === t.id) {
          a.pause();
          a.removeAttribute('src');

          if (url) {
            URL.revokeObjectURL(url);
          }

          url = null;
          current = null;

          $('title').textContent = 'Choose a song';
        }

        const r = store('readwrite').delete(t.id);

        r.onsuccess = refresh;
      };

      row.append(play, heart, del);
      list.append(row);
    });
  }

  function save(t) {
    const r = store('readwrite').put(t);

    r.onsuccess = refresh;

    r.onerror = () => {
      msg('Unable to save changes');
    };
  }

  // ==========================================
  // FILE IMPORT
  // ==========================================

  $('files').onchange = async e => {
    const files = [...e.target.files].filter(
      f =>
        f.type.startsWith('audio/') ||
        /\.(mp3|m4a|wav|aac)$/i.test(f.name)
    );

    if (!db) {
      msg('Storage is not ready');
      return;
    }

    let ok = 0;

    for (const f of files) {
      try {
        await new Promise((resolve, reject) => {
          const r = store('readwrite').add({
            name: f.name,
            blob: f,
            fav: false
          });

          r.onsuccess = resolve;
          r.onerror = reject;
        });

        ok++;
      } catch {
        msg(
          'Storage full or unavailable; keep original music files.'
        );

        break;
      }
    }

    msg(`${ok} track(s) imported`);

    e.target.value = '';

    refresh();
  };

  // ==========================================
  // AUDIO PLAYBACK
  // ==========================================

  async function load(id, autoplay) {
    const t = tracks.find(t => t.id === id);

    if (!t) {
      return;
    }

    a.pause();

    if (url) {
      URL.revokeObjectURL(url);
    }

    current = id;
    url = URL.createObjectURL(t.blob);

    a.src = url;
    a.load();

    $('title').textContent = t.name;

    updateFav();
    render();

    // Media Session metadata
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.name,
        artist: 'Pocket MP3 Pro'
      });
    }

    if (autoplay) {
      try {
        await a.play();
      } catch {
        msg('Tap Play to begin playback');
      }
    }
  }

  function updateFav() {
    const t = tracks.find(t => t.id === current);

    $('fav').textContent = t?.fav
      ? '♥ Favorite'
      : '♡ Favorite';
  }

  // ==========================================
  // TRACK NAVIGATION
  // ==========================================

  function next(direction = 1) {
    if (!tracks.length) {
      return;
    }

    const i = tracks.findIndex(t => t.id === current);

    let j;

    if (shuffle && tracks.length > 1) {
      j = Math.floor(Math.random() * (tracks.length - 1));

      if (j >= i && i >= 0) {
        j++;
      }
    } else {
      j = (i + direction + tracks.length) % tracks.length;
    }

    load(tracks[j].id, true);
  }

  // ==========================================
  // PLAYBACK CONTROLS
  // ==========================================

  $('play').onclick = async () => {
    if (!current) {
      if (tracks.length) {
        await load(tracks[0].id, true);
      } else {
        msg('Import MP3 files first');
      }

      return;
    }

    if (a.paused) {
      try {
        await a.play();
      } catch {
        msg('Playback could not start');
      }
    } else {
      a.pause();
    }
  };

  $('next').onclick = () => next(1);

  $('prev').onclick = () => {
    if (a.currentTime > 3) {
      a.currentTime = 0;
    } else {
      next(-1);
    }
  };

  // ==========================================
  // FAVORITES
  // ==========================================

  $('fav').onclick = () => {
    const t = tracks.find(t => t.id === current);

    if (t) {
      save({
        ...t,
        fav: !t.fav
      });
    }
  };

  // ==========================================
  // SHUFFLE AND REPEAT
  // ==========================================

  $('shuffle').onclick = () => {
    shuffle = !shuffle;

    $('shuffle').textContent =
      'Shuffle: ' + (shuffle ? 'on' : 'off');
  };

  $('repeat').onclick = () => {
    repeat =
      repeat === 'all'
        ? 'one'
        : repeat === 'one'
          ? 'off'
          : 'all';

    $('repeat').textContent = 'Repeat: ' + repeat;
  };

  // ==========================================
  // PLAYBACK SPEED
  // ==========================================

  $('speed').onchange = e => {
    a.playbackRate = Number(e.target.value);
  };

  // ==========================================
  // SEEK CONTROL
  // ==========================================

  $('seek').oninput = e => {
    if (Number.isFinite(a.duration) && a.duration > 0) {
      a.currentTime =
        a.duration * Number(e.target.value) / 100;
    }
  };

  // ==========================================
  // SEARCH AND FAVORITES FILTER
  // ==========================================

  $('search').oninput = render;

  $('onlyfav').onchange = render;

  // ==========================================
  // SLEEP TIMER
  // ==========================================

  $('sleep').onchange = e => {
    if (timer) {
      clearTimeout(timer);
    }

    timer = null;

    const mins = Number(e.target.value);

    if (mins > 0) {
      timer = setTimeout(() => {
        a.pause();

        $('sleep').value = '0';

        msg('Sleep timer finished');
      }, mins * 60000);

      msg('Sleep timer set for ' + mins + ' minutes');
    } else {
      msg('Sleep timer off');
    }
  };

  // ==========================================
  // AUDIO EVENTS
  // ==========================================

  a.ontimeupdate = () => {
    $('clock').textContent =
      tx(a.currentTime) + ' / ' + tx(a.duration);

    $('seek').value =
      Number.isFinite(a.duration) && a.duration > 0
        ? String(a.currentTime / a.duration * 100)
        : '0';
  };

  a.onplay = () => {
    $('play').textContent = '⏸ Pause';
  };

  a.onpause = () => {
    $('play').textContent = '▶ Play';
  };

  a.onended = () => {
    if (repeat === 'one') {
      a.currentTime = 0;

      a.play().catch(() => {});
    } else if (
      repeat === 'all' ||
      tracks.findIndex(t => t.id === current) < tracks.length - 1
    ) {
      next(1);
    }
  };

  a.onerror = () => {
    msg('This file could not be played.');
  };

  // ==========================================
  // MEDIA SESSION API
  // ==========================================

  if ('mediaSession' in navigator) {
    const actions = {
      play: () => a.play(),

      pause: () => a.pause(),

      previoustrack: () => next(-1),

      nexttrack: () => next(1),

      seekto: d => {
        if (Number.isFinite(d.seekTime)) {
          a.currentTime = d.seekTime;
        }
      }
    };

    for (const [name, fn] of Object.entries(actions)) {
      try {
        navigator.mediaSession.setActionHandler(name, fn);
      } catch {
        // Ignore unsupported media actions.
      }
    }
  }

  // ==========================================
  // SERVICE WORKER
  // ==========================================

  if (
    'serviceWorker' in navigator &&
    location.protocol === 'https:'
  ) {
    navigator.serviceWorker
      .register('./sw.js')
      .catch(() => {});
  }

})();
