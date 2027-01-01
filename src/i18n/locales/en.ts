// English source bundle. Single source of truth for translation keys — every
// new player-facing string gets a key here first; the per-language files in
// this folder mirror the shape. Vite ships each non-English locale as its own
// lazy chunk (see `src/i18n/index.ts`).
export default {

  'privacy': {
    'policy': 'Privacy policy',
    'settings': 'Privacy settings'
  },
  'gameName': 'Castle Boom',
  'cancel': 'Cancel',
  'close': 'Close',
  'ok': 'Ok',
  'continue': 'Continue',
  'tip': 'Tip',
  'onlyAvailableOn': 'This game is only available on',

  // Accessible names for icon-only controls (read aloud, not seen).
  'ui': {
    'next': 'Next',
    'replay': 'Replay',
    'back': 'Back',
    'play': 'Play',
    'pause': 'Pause',
    'menu': 'Menu',
    'home': 'Home',
    'info': 'Info'
  },

  // The battle: its banners (seen) and the names of its bars and counters (read aloud).
  'battle': {
    'castle': 'Castle {n}',
    'incoming': 'Incoming!',
    'grown': 'Your dragon has grown!',
    'won': 'Castle destroyed!',
    'lost': 'Your fort has fallen!',
    'castleHp': 'Enemy castle',
    'fortHp': 'Your fort',
    'gunsLeft': 'Cannons on the walls: {n}',
    'magesLeft': 'Mages on the walls: {n}',
    'frostLeft': 'Ice mages on the walls: {n}',
    'balls': 'Cannonballs: {n}',
    'guard': 'Shots you can still shoot down: {n}'
  },

  // The wordless control lessons, as sentences for a screen reader.
  'lesson': {
    'aim': 'Drag to aim the cannon.',
    'fire': 'Tap to fire.',
    'guard': 'Tap the shots flying at you to shoot them down.',
    'return': 'Tap when the ring turns gold: your gunner strikes the shot back.',
    'harpoon': 'Aim at the swaying tower and throw the harpoon to tear it down.',
    'dragon': 'Your dragon is full of fire: tap him.',
    'stroke': 'Draw a line over the castle: your dragon burns along it.'
  },

  // After a battle. {n} of `broken` is a percentage beside it.
  'results': {
    'stars': '{n} of 3 stars',
    'broken': 'Castle broken',
    'volleys': 'Volleys',
    'felled': 'Defenders felled',
    'shotDown': 'Shots stopped',
    'triple': 'Triple coins',
    'tripleAria': 'Watch a short video: triple your coins to +{n}'
  },

  // Between two castles: what the coins buy.
  'workshop': {
    'title': 'Workshop',
    'max': 'Fully upgraded',
    'buy': 'Buy {name} for {n} coins',
    'again': 'Try again',
    'balls': {
      'name': 'More cannonballs',
      'desc': 'One more ball in every volley.'
    },
    'powder': {
      'name': 'Gunpowder',
      'desc': 'Every cannonball hits harder.'
    },
    'shell': {
      'name': 'Blast',
      'desc': 'Every hit breaks a wider hole.'
    },
    'fort': {
      'name': 'Bigger fort',
      'desc': 'New towers: your fort holds out much longer.'
    },
    'walls': {
      'name': 'Fort walls',
      'desc': 'Your fort can take more hits.'
    },
    'guard': {
      'name': 'Small guns',
      'desc': 'One more gun that shoots enemy shots down.'
    },
    'loot': {
      'name': 'Plunder',
      'desc': 'More coins from every battle.'
    }
  },

  // The dragon's window: how he grows, what he can do, what he eats.
  'dragon': {
    'title': 'Your dragon',
    'call': 'Your dragon: {n} full of fire',
    'step': 'Step {n} of {max}',
    'stages': {
      'hatchling': 'Hatchling',
      'youngling': 'Youngling',
      'flier': 'Fledgling',
      'grown': 'Grown dragon',
      'veteran': 'Old dragon',
      'elder': 'Elder dragon'
    },
    'how': 'He grows one step on every new day you come back. At step {grown} he is grown up, at step {max} he is an elder dragon. Days you miss cost nothing: he waits for you.',
    'next': 'Come back tomorrow and he grows again.',
    'oldest': 'He is as big and strong as a dragon can get.',
    'reach': 'Line of fire',
    'metres': '{n} m',
    'heat': 'Heat',
    'fire': 'Great blows against a castle fill him with fire. When he is full, call him and draw a line over the castle.',
    'feed': 'Feed him',
    'meals': 'Meals: {n}',
    'empty': 'Destroy a castle: there is food for him in the ruins.',
    'foods': {
      'ice': {
        'name': 'Frozen meat',
        'desc': 'His fire turns to frost and spreads wider.'
      },
      'iron': {
        'name': 'Iron meat',
        'desc': 'Longer horns and hotter fire.'
      },
      'gold': {
        'name': 'Golden meat',
        'desc': 'He fills with fire faster.'
      }
    }
  },

  'pause': {
    'title': 'Paused',
    'resume': 'Resume',
    'controls': 'Controls',
    'giveUp': 'Give up',
    'giveUpAsk': 'Give up this battle? It counts as a defeat.',
    'label': {
      'aim': 'Aim',
      'fire': 'Fire',
      'guard': 'Shoot down'
    }
  },

  // Two players at one computer.
  'duel': {
    'title': 'Two players',
    'blue': 'Blue',
    'red': 'Red',
    'turnBlue': 'Blue fires!',
    'turnRed': 'Red fires!',
    'winBlue': 'Blue wins!',
    'winRed': 'Red wins!',
    'how': 'Fire in turn until a castle falls. While the other one fires, shoot down the balls that come at you.',
    'stops': 'Balls you can still shoot down: {n}',
    'start': 'Start',
    'again': 'Rematch',
    'leave': 'Leave duel'
  },

  'hud': {
    'mute': 'Mute sound',
    'unmute': 'Unmute sound'
  },

  'options': {
    'title': 'Options',
    'general': 'General',
    'audio': 'Audio',
    'language': 'Language',
    'difficulty': 'Difficulty',
    'difficulties': {
      'easy': 'Easy',
      'medium': 'Medium',
      'hard': 'Hard'
    },
    'difficultyHints': {
      'easy': 'Only a few enemies fire at the same time.',
      'medium': 'More and more enemies fire at the same time.',
      'hard': 'Enemy fire grows fast. You earn more coins.'
    },
    'difficultyNext': 'Counts from the next battle.',
    'soundEffects': 'Sound Effects',
    'music': 'Music',
    'haptics': 'Vibration',
    'on': 'On',
    'off': 'Off',
    'close': 'Close',
    'resetProgress': 'Reset progress',
    'resetAsk': 'Reset all progress?',
    'resetConfirm': 'Reset everything',
    'keyboard': {
      'auto': 'Detect keyboard layout',
      'layout': 'Keyboard layout',
      'detected': 'Detected: {layout}',
      'bindings': 'Key bindings',
      'press': 'Press a key… (Esc to cancel)',
      'reset': 'Reset keys'
    },
    'actions': {
      'fire': 'Fire',
      'aimUp': 'Aim up',
      'aimDown': 'Aim down',
      'aimLeft': 'Aim left',
      'aimRight': 'Aim right',
      'dragon': 'Call the dragon'
    },
    'resetBody': 'You start again at the first castle: your coins, upgrades and stars are lost. Your settings stay. This cannot be undone.'
  },

  // Tester tool.
  'cheat': {
    'on': 'Cheats on: Shift+Ctrl+Alt+F1 opens the cheat panel',
    'off': 'Cheats off',
    'title': 'Cheat panel',
    'note': 'A save that used a cheat posts no leaderboard scores.',
    'coins': 'Coins'
  },

  // The guest's sign-in, where a portal has one.
  'hub': {
    'kongSignIn': 'Sign in',
    'kongSignInAria': 'Sign in to {portal} so your stats count on the leaderboards and earn badges'
  },

  'leaderboard': {
    'title': 'Leaderboard',
    'rank': '#',
    'player': 'Player',
    'empty': 'No one is on the board yet. Be the first!',
    'failed': 'Couldn\'t reach the leaderboard.',
    'loading': 'Loading…',
    'you': 'You',
    'yourRank': 'You are #{n} of {total}',
    'of': 'of {n} players',
    'tabGlobal': 'Global',
    'score': 'Fame',
    'flair': 'Castle'
  },

  'saveStatus': {
    'restoredTitle': 'Cloud save restored',
    'tap': 'tap',
    'pausedTitle': 'Cloud sync paused',
    'pausedBody': 'Playing offline. Your progress is saved here.',
    'retry': 'Retry',
    'dismiss': 'dismiss',
    'restoredBody': '+{n} bonus coins for the recovery'
  },

  'adsBlocked': {
    'title': 'Couldn\'t show ad',
    'body': 'We tried to show you a video so you could earn your reward, but something on your browser is blocking ads.',
    'allowPrefix': 'Please allow ads on',
    'allowSuffix': '(or pause your ad-blocker for this game) and try again.',
    'gotIt': 'Got it'
  },

  'loading': {
    'tooLong': 'Loading taking too long? Try disabling your ad blocker and refresh.'
  },

  'license': {
    'denied': 'Access Denied: Please purchase a license.'
  }
}
