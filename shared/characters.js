export const CHARACTERS = [
  { id: 'classic', name: 'Nhân vật 3D', kind: 'classic', available: true },
  {
    id: 'kha-banh', name: 'Khá Bảnh múa quạt', kind: 'gif', available: true,
    file: 'characters/kha-banh.gif', greenScreen: true, author: 'CurtisPham / Tenor',
    source: 'https://tenor.com/view/kha-banh-mua-quat-a-cau-banh-cau-banh-hay-hay-hay-gif-27503898',
  },
  {
    id: 'oiia-cat', name: 'Mèo OIIA', kind: 'gif', available: true,
    file: 'characters/oiia-cat.gif', author: 'oioioiaoiacat87 / Tenor',
    source: 'https://tenor.com/view/oiia-cat-cat-cats-funny-cats-cats-funny-gif-15179313131732078985',
  },
  {
    id: 'dancing-cats', name: 'Nhóm mèo nhảy', kind: 'gif', available: true,
    file: 'characters/dancing-cats.gif', author: 'batsoui / Tenor',
    source: 'https://tenor.com/view/dancing-cats-dancing-cat-dancing-cat-transparent-gif-6694320698818107242',
  },
  {
    id: 'spongebob-gif', name: 'SpongeBob nhảy', kind: 'gif', available: true,
    file: 'characters/spongebob.gif', author: 'socialhalitosis / Tenor',
    source: 'https://tenor.com/view/spongebob-spongebob-meme-spongebob-dance-dancing-spongebob-spongebob-dancing-gif-16596734679854748848',
  },
  {
    id: 'dancing-cat-3d', name: 'Mèo nhảy 3D', kind: 'model', available: false,
    author: 'mudachelo', license: 'CC Attribution',
    source: 'https://sketchfab.com/3d-models/dancing-cat-60bb0b2b475548baaf0154773c825b1e',
  },
  {
    id: 'spongebob-3d', name: 'SpongeBob 3D', kind: 'model', available: false,
    author: 'Renato Solar Gomez', license: 'CC Attribution',
    source: 'https://sketchfab.com/3d-models/spongebob-dancing-dfb98c35de594cb59c0b60f4318de30c',
  },
];

export function normalizeCharacterId(id) {
  return CHARACTERS.find(character => character.id === id && character.available)?.id || 'classic';
}

export function getCharacter(id) {
  return CHARACTERS.find(character => character.id === normalizeCharacterId(id));
}
