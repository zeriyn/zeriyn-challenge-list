import Home from './pages/Home.js';
import List from './pages/List.js';
import Leaderboard from './pages/Leaderboard.js';
import Roulette from './pages/Roulette.js';
import Submit from './pages/Submit.js';
import Admin from './pages/Admin.js';
import Account from './pages/Account.js';
import Profile from './pages/Profile.js';
import Opinions from './pages/Opinions.js';
import Level from './pages/Level.js';

export default [
    { path: '/', component: Home },
    { path: '/list', component: List },
    { path: '/level/:id', component: Level },
    { path: '/leaderboard', component: Leaderboard },
    { path: '/roulette', component: Roulette },
    { path: '/opinions', component: Opinions },
    { path: '/submit', component: Submit },
    { path: '/admin', component: Admin },
    { path: '/account', component: Account },
    { path: '/profile', component: Profile },
    { path: '/profile/:username', component: Profile },
];
