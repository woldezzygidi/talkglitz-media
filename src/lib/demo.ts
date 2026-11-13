/**
 * Sample content used when IG_ACCESS_TOKEN is not set.
 *
 * It is shaped exactly like Instagram's API responses, so it runs through the
 * same code path as the real feed. None of it describes real events.
 */

import type { IgMedia, Profile } from './types';

const HOUR = 3_600_000;

const img = (seed: number, ratio: '4x5' | '9x16' | '1x1' = '4x5') => `/demo-media/${seed}?r=${ratio}`;

interface Sample {
  type: IgMedia['media_type'];
  product?: IgMedia['media_product_type'];
  hoursAgo: number;
  likes: number;
  comments: number;
  slides?: number;
  caption: string;
}

const SAMPLES: Sample[] = [
  {
    type: 'VIDEO',
    product: 'REELS',
    hoursAgo: 1.4,
    likes: 18_420,
    comments: 962,
    caption:
      'Owambe season is officially open 💃🏾\n\nThe aso-oke at this weekend’s Ikoyi wedding had the whole hall on its feet, and the money-spraying started before the rice came out. Watch to the end for the entrance of the night.\n.\n.\n.\n#Owambe #AsoOke #LagosWeddings #NaijaStyle',
  },
  {
    type: 'CAROUSEL_ALBUM',
    hoursAgo: 4,
    likes: 9_310,
    comments: 411,
    slides: 5,
    caption:
      'Red carpet roundup: nine looks we can’t stop talking about ✨\n\nFloor-length adire, sharply cut agbada and one cape that needed its own seat. Our style desk ranked every one, so swipe through and tell us where we got it wrong.\n\n#RedCarpet #NaijaFashion #Nollywood #NaijaStyle',
  },
  {
    type: 'IMAGE',
    hoursAgo: 9,
    likes: 6_204,
    comments: 187,
    caption:
      'New Music Friday is stacked 🎶\n\nSeven Afrobeats drops you’ll have on repeat this weekend, all in one playlist. Link in bio.\n\n#NewMusicFriday #Afrobeats #NaijaMusic',
  },
  {
    type: 'VIDEO',
    hoursAgo: 21,
    likes: 12_877,
    comments: 640,
    caption:
      '“I almost quit acting twice.” Our sit-down with one of Nollywood’s breakout faces gets very honest about the early days, the rejections and the role that changed everything. The full conversation is on our page now.\n\n#Nollywood #TalkGlitzInterviews',
  },
  {
    type: 'IMAGE',
    hoursAgo: 30,
    likes: 21_055,
    comments: 2_304,
    caption:
      'Detty December ticket prices are out and Lagos has questions 👀\n\nWe put this year’s biggest concerts side by side with last year’s. Regular, VIP, table for ten: see what moved, and by how much.\n\n#DettyDecember #LagosConcerts #Afrobeats',
  },
  {
    type: 'CAROUSEL_ALBUM',
    hoursAgo: 52,
    likes: 15_690,
    comments: 518,
    slides: 4,
    caption:
      'Ojude Oba never misses 🐎\n\nThe regberegbe families turned Ijebu-Ode into a runway again this year. Horses, lace, coral and more gele than the eye can count.\n\n#OjudeOba #IjebuOde #YorubaCulture #NaijaStyle',
  },
  {
    type: 'VIDEO',
    product: 'REELS',
    hoursAgo: 75,
    likes: 33_140,
    comments: 4_112,
    caption:
      'Eviction night reactions were LOUD 😭 The house, the viewing centres, the timeline: nobody saw that one coming.\n\n#BBNaija #RealityTV',
  },
  {
    type: 'IMAGE',
    hoursAgo: 98,
    likes: 4_480,
    comments: 139,
    caption:
      'Box office watch 🍿 A Lagos-set heist comedy has topped the weekend chart for the third week running. Here’s how it stacks up against the all-time list.\n\n#Nollywood #BoxOffice',
  },
  {
    type: 'IMAGE',
    hoursAgo: 121,
    likes: 7_902,
    comments: 1_020,
    caption:
      'Squad list is out ahead of the qualifiers ⚽ Two surprise call-ups, one big name missing. Who would you have picked?\n\n#SuperEagles #NaijaSports',
  },
  {
    type: 'CAROUSEL_ALBUM',
    hoursAgo: 146,
    likes: 8_815,
    comments: 276,
    slides: 6,
    caption:
      'Lagos Fashion Week, day two: the street style was louder than the runway 📸\n\n#LagosFashionWeek #NaijaFashion #StreetStyle',
  },
  {
    type: 'VIDEO',
    hoursAgo: 170,
    likes: 27_300,
    comments: 1_904,
    caption:
      'Skit of the week 🤣 When your Nigerian mum finds out the “small get-together” was an all-night owambe.\n\n#NaijaComedy #Owambe',
  },
  {
    type: 'IMAGE',
    hoursAgo: 196,
    likes: 3_911,
    comments: 322,
    caption:
      'Fake flagship phones are flooding Computer Village again 📱 Five checks to run before you hand over your money.\n\n#NaijaTech #ComputerVillage',
  },
  {
    type: 'IMAGE',
    hoursAgo: 220,
    likes: 5_127,
    comments: 890,
    caption:
      'Amapiano or Afrobeats? Our weekend poll is live on stories and it’s closer than we expected.\n\n#Afrobeats #Amapiano #NaijaMusic',
  },
  {
    type: 'VIDEO',
    product: 'REELS',
    hoursAgo: 262,
    likes: 11_460,
    comments: 305,
    caption:
      'Behind the scenes at a Lagos video shoot 🎬 Forty dancers, one take, and rain that would not stop.\n\n#Afrobeats #BTS #NaijaMusic',
  },
  {
    type: 'IMAGE',
    hoursAgo: 300,
    likes: 6_640,
    comments: 1_480,
    caption:
      'Throwback Thursday: the 2010s Naija hits that still clear every dance floor. How many can you name from the first five seconds?\n\n#TBT #NaijaMusic #Afrobeats',
  },
  {
    type: 'CAROUSEL_ALBUM',
    hoursAgo: 340,
    likes: 2_950,
    comments: 164,
    slides: 3,
    caption:
      'Abuja’s food scene is having a moment 🍛 Six new spots our team tried this month, ranked.\n\n#AbujaEats #NaijaFood',
  },
  {
    type: 'IMAGE',
    hoursAgo: 390,
    likes: 1_870,
    comments: 58,
    caption: '#Owambe #NaijaStyle #AsoOke',
  },
  {
    type: 'IMAGE',
    hoursAgo: 450,
    likes: 2_210,
    comments: 73,
    caption: '',
  },
];

export function demoMedia(now = Date.now()): IgMedia[] {
  return SAMPLES.map((s, i) => {
    const id = String(17_900_000_000_000_001n + BigInt(i));
    const isReel = s.product === 'REELS';
    const cover = img(i + 1, isReel ? '9x16' : '4x5');
    return {
      id,
      caption: s.caption,
      media_type: s.type,
      media_product_type: s.product ?? 'FEED',
      // Demo videos have a poster but no file, which exercises the same
      // fallback Instagram triggers when it withholds a video URL.
      media_url: s.type === 'VIDEO' ? undefined : cover,
      thumbnail_url: s.type === 'VIDEO' ? cover : undefined,
      permalink: 'https://www.instagram.com/talkglitz/',
      timestamp: new Date(now - s.hoursAgo * HOUR).toISOString().replace('.000Z', '+0000'),
      like_count: s.likes,
      comments_count: s.comments,
      children: s.slides
        ? {
            data: Array.from({ length: s.slides }, (_, n) => ({
              id: `${id}${n}`,
              media_type: 'IMAGE' as const,
              media_url: img((i + 1) * 10 + n, '4x5'),
            })),
          }
        : undefined,
    };
  });
}

export function demoStories(now = Date.now()): IgMedia[] {
  return [1.5, 4, 9, 14, 19.5, 23.4].map((hoursAgo, i) => ({
    id: String(18_000_000_000_000_001n + BigInt(i)),
    media_type: 'IMAGE' as const,
    media_product_type: 'STORY' as const,
    media_url: img(200 + i, '9x16'),
    permalink: 'https://www.instagram.com/talkglitz/',
    timestamp: new Date(now - hoursAgo * HOUR).toISOString(),
  }));
}

export const demoProfile: Profile = {
  username: 'talkglitz',
  name: 'TalkGlitz Media',
  bio: 'Nigerian entertainment and pop culture platform.',
  avatar: '/logo.webp',
  followers: null,
  mediaCount: null,
};
