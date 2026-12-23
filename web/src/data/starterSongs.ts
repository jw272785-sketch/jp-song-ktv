import type { Song } from '../types';
import { matchVocabInLine } from './vocabBank';

interface RawStarterLine {
  time: number;
  jp: string;
  romaji: string;
  zh: string;
}

const MARUNOUCHI_LINES: RawStarterLine[] = [
  {
    time: 28.22,
    jp: '報酬は入社後並行線で',
    romaji: 'ho-u-shu-u wa  nyu-u-sha-go  he-i-ko-u-se-n de',
    zh: '薪水入职后一直走平行线',
  },
  {
    time: 33.04,
    jp: '東京は愛せど何もない',
    romaji: 'to-u-kyo-u wa  a-i-se-do  na-ni-mo-na-i',
    zh: '纵然爱着东京，却也一无所有',
  },
  {
    time: 37.71,
    jp: 'リッケン620頂戴',
    romaji: 'ri-kke-n  si-kku-su-to-u-o-o  cho-u-da-i',
    zh: '把那把 Ricken 620 吉他给我吧',
  },
  {
    time: 42.5,
    jp: '19万も持っていない',
    romaji: 'ju-u-kyu-u-ma-n mo  mo-tte-i-na-i',
    zh: '我连十九万日元都拿不出来',
  },
  {
    time: 46.41,
    jp: '御茶の水',
    romaji: 'o-cha-no-mi-zu',
    zh: '御茶之水（东京乐器街）',
  },
  {
    time: 48.32,
    jp: 'マーシャルの匂いで飛んじゃって大変さ',
    romaji: 'ma-a-sha-ru no  ni-o-i de  to-n-ja-tte  ta-i-he-n sa',
    zh: '闻到 Marshall 音箱的气味就飘起来不得了',
  },
  {
    time: 53.13,
    jp: '毎晩絶頂に達して居るだけ',
    romaji: 'ma-i-ba-n  ze-tcho-u ni  ta-sshi-te  i-ru da-ke',
    zh: '不过是每晚都沉浸在极致快感里',
  },
  {
    time: 58.09,
    jp: 'ラット1つを商売道具にしているさ',
    romaji: 'ra-tto  hi-to-tsu o  sho-u-ba-i-do-u-gu ni  shi-te-i-ru sa',
    zh: '就靠一块 RAT 效果器当谋生家当',
  },
  {
    time: 62.58,
    jp: 'そしたらベンジーが肺に映ってトリップ',
    romaji: 'so-shi-ta-ra  be-n-ji-i ga  ha-i ni  u-tsu-tte  to-ri-ppu',
    zh: '那样的话 Benzie 便映入肺腑让人迷醉',
  },
  {
    time: 86.07,
    jp: '最近は銀座で警官ごっこ',
    romaji: 'sa-i-ki-n wa  gi-n-za de  ke-i-ka-n  go-kko',
    zh: '最近常在银座玩着扮警察游戏',
  },
  {
    time: 90.55,
    jp: '国境は越えても盛者必衰',
    romaji: 'ko-kkyo-u wa  ko-e-te-mo  jo-u-sha  hi-ssu-i',
    zh: '纵使跨越国境，也是盛者必衰',
  },
  {
    time: 95.4,
    jp: '領収書を書いて頂戴',
    romaji: 'ryo-u-shu-u-sho o  ka-i-te  cho-u-da-i',
    zh: '请给我开一张收据吧',
  },
  {
    time: 100.03,
    jp: '税理士なんて就いて居ない後楽園',
    romaji: 'ze-i-ri-shi na-n-te  tsu-i-te-i-na-i  ko-u-ra-ku-e-n',
    zh: '哪雇得起什么税务师啊，后乐园',
  },
  {
    time: 106.14,
    jp: '将来僧になって結婚して欲しい',
    romaji: 'sho-u-ra-i  so-u ni na-tte  ke-kko-n  shi-te ho-shi-i',
    zh: '希望你将来当个僧侣和我结婚',
  },
  {
    time: 111.16,
    jp: '毎晩寝具で遊戯するだけ',
    romaji: 'ma-i-ba-n  shi-n-gu de  yu-u-gi  su-ru da-ke',
    zh: '每晚不过是在床榻间嬉戏罢了',
  },
  {
    time: 115.79,
    jp: 'ピザ屋の彼女になってみたい',
    romaji: 'pi-za-ya no  ka-no-jo ni  na-tte  mi-ta-i',
    zh: '真想试着当一次披萨店员的女朋友',
  },
  {
    time: 120.38,
    jp: 'そしたらベンジー あたしをグレッチで殴って',
    romaji: 'so-shi-ta-ra  be-n-ji-i  a-ta-shi o  gu-re-tchi de  na-gu-tte',
    zh: '那样的话 Benzie，拿 Gretsch 吉他敲打我吧',
  },
  {
    time: 143.8,
    jp: '青 噛んで熟って頂戴',
    romaji: 'a-o  ka-n-de  i-tte  cho-u-da-i',
    zh: '咬碎那抹青涩，带我沉沦吧',
  },
  {
    time: 148.19,
    jp: '終電で帰るってば池袋',
    romaji: 'shu-u-de-n de  ka-e-ru-tte-ba  i-ke-bu-ku-ro',
    zh: '都说了我要搭末班电车回池袋了',
  },
  {
    time: 156.66,
    jp: 'マーシャルの匂いで飛んじゃって大変さ',
    romaji: 'ma-a-sha-ru no  ni-o-i de  to-n-ja-tte  ta-i-he-n sa',
    zh: '闻到 Marshall 音箱的气味就飘起来不得了',
  },
  {
    time: 161.44,
    jp: '毎晩絶頂に達して居るだけ',
    romaji: 'ma-i-ba-n  ze-tcho-u ni  ta-sshi-te  i-ru da-ke',
    zh: '不过是每晚都沉浸在极致快感里',
  },
  {
    time: 166.39,
    jp: 'ラット1つを商売道具にしているさ',
    romaji: 'ra-tto  hi-to-tsu o  sho-u-ba-i-do-u-gu ni  shi-te-i-ru sa',
    zh: '就靠一块 RAT 效果器当谋生家当',
  },
  {
    time: 170.89,
    jp: 'そしたらベンジーが肺に映ってトリップ',
    romaji: 'so-shi-ta-ra  be-n-ji-i ga  ha-i ni  u-tsu-tte  to-ri-ppu',
    zh: '那样的话 Benzie 便映入肺腑让人迷醉',
  },
  {
    time: 175.93,
    jp: '将来僧になって結婚して欲しい',
    romaji: 'sho-u-ra-i  so-u ni na-tte  ke-kko-n  shi-te ho-shi-i',
    zh: '希望你将来当个僧侣和我结婚',
  },
  {
    time: 180.6,
    jp: '毎晩寝具で遊戯するだけ',
    romaji: 'ma-i-ba-n  shi-n-gu de  yu-u-gi  su-ru da-ke',
    zh: '每晚不过是在床榻间嬉戏罢了',
  },
  {
    time: 185.46,
    jp: 'ピザ屋の彼女になってみたい',
    romaji: 'pi-za-ya no  ka-no-jo ni  na-tte  mi-ta-i',
    zh: '真想试着当一次披萨店员的女朋友',
  },
  {
    time: 189.99,
    jp: 'そしたらベンジー あたしをグレッチで殴って',
    romaji: 'so-shi-ta-ra  be-n-ji-i  a-ta-shi o  gu-re-tchi de  na-gu-tte',
    zh: '那样的话 Benzie，拿 Gretsch 吉他敲打我吧',
  },
];

export const STARTER_SONGS: Song[] = [
  {
    id: 'yt:Sy_08-HcR3Y',
    videoId: 'Sy_08-HcR3Y',
    title: '丸の内サディスティック',
    artist: '椎名林檎',
    thumbnail: 'https://i.ytimg.com/vi/Sy_08-HcR3Y/hqdefault.jpg',
    offsetSec: 0,
    source: 'curated',
    addedAt: Date.now(),
    lines: MARUNOUCHI_LINES.map((line) => ({
      ...line,
      wordIds: matchVocabInLine(line.jp),
    })),
  },
];
