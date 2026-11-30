import { createRouter, createWebHashHistory } from 'vue-router';
import DeckBuilder from './views/DeckBuilder.vue';
import DeckList from './views/DeckList.vue';
import BlankPage from './views/BlankPage.vue';

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'builder', component: DeckBuilder },
    { path: '/decks', name: 'decks', component: DeckList },
    { path: '/blank', name: 'blank', component: BlankPage },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
