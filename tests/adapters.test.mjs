import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLegendPayload } from '../scripts/adapters/legend.mjs';
import { parseSabayPayload } from '../scripts/adapters/sabay.mjs';
import { parsePrimeHtml } from '../scripts/adapters/prime.mjs';

test('Legend parser maps cinemaProviderCinemaId, converts UTC startTime to ICT, and parses coming soon', () => {
  const result = parseLegendPayload({
    cinemas: [
      {
        id: 'aad53fe0-e5ad-4bf2-b8d9-142c97879f57',
        cinemaProviderCinemaId: '4b7bb88c-a4cf-f011-8195-002248ba65ed',
        name: 'Fable By Legend',
        address: 'Inside Factory Phnom Penh',
        openHour: '08:00',
        closeHour: '22:00',
        numberOfHalls: 3,
        cinemaProvider: { code: 'fable' },
      },
      {
        id: '0530e7fb-13ce-4451-b900-3e97c9cea7a8',
        cinemaProviderCinemaId: 'HERI',
        name: 'Legend Heritage Walk',
        address: 'Siem Reap',
        openHour: '09:30',
        closeHour: '22:30',
        numberOfHalls: 5,
        cinemaProvider: { code: 'legend' },
      },
    ],
    nowShowing: [
      {
        id: 'c4494028-9e73-4c16-850f-fe885f1099a1',
        title: 'Avengers: Doomsday',
        rating: 'PG',
        genreName: 'Superhero;Action',
        runTime: 150,
        openingDate: '2026-12-17',
        vistaFilmId: 'HO00000148',
        bannerImageUrl: 'https://legen-digital-cdn.app.vista.co/media/entity/get/FilmPosterGraphic/HO00000148',
        trailerUrl: 'https://www.youtube.com/watch?v=_UlPZFvGsoU',
        shareUrl: 'https://legend.com.kh/movies/HO00000148?hasSession=true',
      },
    ],
    comingSoon: [
      {
        id: 'a1b495d9-3219-45d0-a81e-b5ba6b300c4d',
        title: 'Jumanji: Open World',
        rating: 'PG',
        genreName: 'Adventure;Fantasy',
        openingDate: '2026-12-24',
        filmHOPK: 'HO00000283',
        isAdvancedTicket: true,
      },
    ],
    sessions: [
      {
        id: '87b51ff7-1d39-4a36-85f9-a1a68a3eaa4d',
        scheduledFilmId: 'c4494028-9e73-4c16-850f-fe885f1099a1',
        cinemaProviderCinemaId: 'HERI',
        sessionBusinessDate: '2026-12-20',
        screenName: 'Hall 4',
        formatName: '3D',
        attributes: [
          { shortName: '3D Format' },
          { shortName: 'Eng Lang' },
          { shortName: 'KH Sub' },
        ],
        startTime: '2026-12-20T11:15:00.000Z',
      },
      {
        id: 'rascal-morning',
        scheduledFilmId: 'c4494028-9e73-4c16-850f-fe885f1099a1',
        cinemaProviderCinemaId: 'HERI',
        sessionBusinessDate: '2026-12-21',
        screenName: 'Hall 5',
        formatName: '2D',
        attributes: [],
        startTime: '2026-12-21T02:30:00.000Z',
      },
      {
        id: 'midnight-rollover',
        scheduledFilmId: 'c4494028-9e73-4c16-850f-fe885f1099a1',
        cinemaProviderCinemaId: 'HERI',
        sessionBusinessDate: '2026-12-20',
        screenName: 'Hall 1',
        formatName: '2D',
        attributes: [],
        startTime: '2026-12-20T17:15:00.000Z',
      },
    ],
  });

  assert.equal(result.branches.length, 2);
  assert.equal(result.branches[1].city, 'Siem Reap');
  assert.equal(result.movies.length, 2);
  assert.equal(result.showtimes.length, 3);

  const st = result.showtimes[0];
  assert.equal(st.branchName, 'Legend Heritage Walk');
  assert.equal(st.city, 'Siem Reap');
  assert.equal(st.date, '2026-12-20');
  // True UTC 11:15Z -> 18:15 ICT (6:15 PM)
  assert.equal(st.time, '18:15');
  assert.equal(st.format, '3D');
  assert.equal(st.language, 'Eng');
  assert.equal(st.subtitle, 'KH');

  const morning = result.showtimes[1];
  assert.equal(morning.date, '2026-12-21');
  assert.equal(morning.time, '09:30');

  const rollover = result.showtimes[2];
  assert.equal(rollover.date, '2026-12-21');
  assert.equal(rollover.time, '00:15');
});

test('Sabay parser extracts full multi-date showtimes from /api/show-movie payload', () => {
  const result = parseSabayPayload({
    cinemas: [
      {
        id: '0000008101',
        name: 'Sabay Cinema Aeon Phnom Penh',
        nameAlt: 'សប្បាយស៊ីណេម៉ា សាខាអ៊ីអនម៉ល ភ្នំពេញ',
        address_details_en: 'Phnom Penh (Aeon1)',
        tel: '+855 98 888 126',
      },
    ],
    nowShowing: [
      {
        id: 'HO00002203',
        name: 'AVENGERS: Doomsday (Infinity Vision)',
        nameKh: 'AVENGERS: Doomsday (Infinity Vision)',
        duration: { hour: 2, minute: 31 },
        releaseDate: '2026-12-17T00:00:00.000+0700',
        tag: 'Superhero / Advanture',
        posterImage: '/load_file/movie/file_20264401034414.jpg',
        trailerVideo: 'https://www.youtube.com/embed/oAfkFjWfRUA?&autoplay=1',
        rating: 'PG',
      },
    ],
    comingSoon: [
      {
        id: 'HO00002166',
        name: 'Choose Me',
        nameKh: 'ពុកម៉ែឈ្នះហើយ',
        duration: { hour: 1, minute: 45 },
        releaseDate: '2026-12-24T00:00:00.000+0700',
        tag: 'Drama',
        isAdvancedTicket: 1,
      },
    ],
    showMovieByDate: [
      [
        {
          location: 'Sabay Cinema Aeon Phnom Penh',
          theaters: [
            {
              name: 'Theatre 2',
              cinema_id: '0000008101',
              movies: [
                {
                  title: 'AVENGERS: Doomsday (Infinity Vision)',
                  category: 'Infinity Vision 3D',
                  sound: 'EN/KH',
                  movies: [
                    { sessionId: '221397', showTime: '2026-12-20T11:00:00' },
                    { sessionId: '221398', showTime: '2026-12-20T14:00:00' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    ],
  });

  assert.equal(result.branches.length, 1);
  assert.equal(result.movies.length, 2);
  assert.equal(result.movies[0].posterUrl, 'https://sabaycinema.com/load_file/movie/file_20264401034414.jpg');
  assert.equal(result.movies[0].trailerUrl, 'https://www.youtube.com/watch?v=oAfkFjWfRUA');
  assert.deepEqual(result.movies[0].genres, ['Superhero', 'Adventure']);
  assert.equal(result.movies[1].titleKh, 'ពុកម៉ែឈ្នះហើយ');

  assert.equal(result.showtimes.length, 2);
  assert.equal(result.showtimes[0].sourceMovieId, 'HO00002203');
  assert.equal(result.showtimes[0].time, '11:00');
  assert.equal(result.showtimes[0].format, 'Infinity Vision 3D');
  assert.equal(result.showtimes[0].hall, 'Theatre 2');
  assert.equal(result.showtimes[0].language, 'EN');
  assert.equal(result.showtimes[0].subtitle, 'KH');
});

test('Prime parser extracts active ShoppingCart slots, past slots, and /Home/Upcoming div.column cards', () => {
  const homeHtml = `
    <ul class="tab-nav2" role="tablist">
      <li role="tab"><a href="#tab_1" class="ui-tabs-anchor">Sun, 20 - Dec</a></li>
    </ul>
    <div id="tab_1">
      <div id="posts">
        <div class="col-md-3">
          <div class="row text-excerpt">
            <div class="col-2">3D-PG</div>
            <div class="col-10">Avengers: Doomsday</div>
          </div>
          <div class="col-md-7 itemsContainer-sam">
            <a class="sammoviemousehover-sam" href="/Home/GetMovieDetails?EventID=2899">
              <img src="https://thumbnail.primecineplex.com/Thumbnail/MoviePoster/17 (3).jpg" />
            </a>
          </div>
          <div class="col-md-5">
            <div class="col-6">
              <div class="sambranchbg">Samai</div>
              <div>
                <a class="time-mark-sold-outoffshow-fastschedule" href="#">09:30 H1</a>
                <a href="/ShoppingCart/Index?EventId=2899&amp;ShowID=142689&amp;RatingDescription=PG&amp;RunTime=2 Hrs 30 mins &amp;ShowCategory=3D&amp;ShowDate=12/20/2026 6:30:00 PM&amp;TheatreName=Prime Cineplex Samai Square&amp;EventName=Avengers: Doomsday&amp;AuditoriumName=VIP Couple Hall&amp;Genre=Action, Superhero&amp;Subtitle=KH&amp;occupancy=Filling Fast">18:30 VC</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const upcomingHtml = `
    <div class="seven column doubling ui grid">
      <div class="column">
        <div class="row text-excerpt">
          <div class="col-3">3D-PG</div>
          <div class="col-9">Jumanji: Open World/ JUMANJI: ការគេចចេញដ៏អស្ចារ្យ</div>
        </div>
        <div class="movie itemsContainer">
          <a href="/Home/GetComingSoonMovieDetails?EventID=2974">
            <img src="https://thumbnail.primecineplex.com/Thumbnail/MoviePoster/24-2b.jpg" />
          </a>
        </div>
        <div>
          <div class="sammovieindexcomingsoon"><strong>Release Date:</strong> Thu, 24 Dec 2026</div>
          <div class="sammovieindexcomingsoon"><strong>Sub Title:</strong> KH</div>
          <div class="sammovieindexcomingsoon"><strong>Duration:</strong> 121 mins</div>
          <div class="sammovieindexcomingsoon"><strong>Genre:</strong> Action, Adventure, Comedy</div>
        </div>
      </div>
    </div>
  `;

  const result = parsePrimeHtml({
    homeHtml,
    upcomingHtml,
    referenceDate: '2026-12-20',
  });

  assert.equal(result.branches.length, 1);
  assert.equal(result.branches[0].name, 'Prime Cineplex Samai Square');
  assert.equal(result.movies.length, 2);

  const avengers = result.movies.find((m) => m.sourceId === '2899');
  assert.equal(avengers.runtimeMinutes, 150);
  assert.deepEqual(avengers.genres, ['Action', 'Superhero']);
  assert.equal(
    avengers.posterUrl,
    'https://thumbnail.primecineplex.com/Thumbnail/MoviePoster/17%20(3).jpg',
  );

  const jumanji = result.movies.find((m) => m.sourceId === '2974');
  assert.equal(jumanji.status, 'coming_soon');
  assert.equal(jumanji.title, 'Jumanji: Open World');
  assert.equal(jumanji.titleKh, 'JUMANJI: ការគេចចេញដ៏អស្ចារ្យ');
  assert.equal(jumanji.releaseDate, '2026-12-24');
  assert.equal(jumanji.runtimeMinutes, 121);

  assert.equal(result.showtimes.length, 2);
  const past = result.showtimes.find((s) => s.status === 'past_or_sold_out');
  const active = result.showtimes.find((s) => s.status === 'available');
  assert.equal(past.time, '09:30');
  assert.equal(past.hall, 'Hall 1');
  assert.equal(active.time, '18:30');
  assert.equal(active.hall, 'VIP Couple Hall');
  assert.equal(active.subtitle, 'KH');
});
