interface ReadingBook {
  title: string;
  author: string;
  isbn: string;
  coverUrl?: string;
  progress?: number;
  pages: number;
  color: string;
  gap: number;
  tilt: number;
}

export const goodreadsReadingShelf = 'https://www.goodreads.com/review/list/13428832-k-t?shelf=currently-reading';

export const currentlyReading: ReadingBook[] = [
  {
    title: 'Lonesome Dove',
    author: 'Larry McMurtry',
    isbn: '9780671683900',
    coverUrl: 'https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1559668037i/256008.jpg',
    pages: 960,
    color: '#6F4132',
    gap: 30,
    tilt: -2,
  },
];

export const booksFinishedIn2026 = 34;

// Read in 2026
export const readIn2026 = [
  { title: "Sharp Objects", author: "Gillian Flynn", isbn: "", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1596276478i/54774986.jpg", pages: 272, color: "#39323D", gap: 28, tilt: 2, status: "Finished" },
  { title: "Dracula", author: "Bram Stoker", isbn: "9780393970128", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1387151694i/17245.jpg", pages: 488, color: "#613133", gap: 30, tilt: -2, status: "4 stars" },
  { title: "Yesteryear", author: "Caro Claire Burke", isbn: "9780593804216", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1775928464i/250925398.jpg", pages: 394, color: "#745945", gap: 28, tilt: 2, status: "3 stars" },
  { title: "The Calamity Club", author: "Kathryn Stockett", isbn: "9781954118812", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1763049143i/228820257.jpg", pages: 638, color: "#754B51", gap: 30, tilt: -2, status: "5 stars" },
  { title: "Leviathan Wakes", author: "James S.A. Corey", isbn: "9781841499888", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1411013134i/8855321.jpg", pages: 561, color: "#233C49", gap: 30, tilt: -2, status: "4 stars" },
  { title: "The Road", author: "Cormac McCarthy", isbn: "9780307265432", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1600241424i/6288.jpg", pages: 241, color: "#3C4447", gap: 28, tilt: 2, status: "3 stars" },
  { title: "A Short Stay in Hell", author: "Steven L. Peck", isbn: "9780983748427", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1751978801i/13456414.jpg", pages: 108, color: "#512C34", gap: 24, tilt: -2, status: "5 stars" },
  { title: "Welcome to the Hyunam-Dong Bookshop", author: "Hwang Bo-Reum", isbn: "", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1688424684i/133938826.jpg", pages: 307, color: "#665446", gap: 28, tilt: 2, status: "4 stars" },
  { title: "World War Z: An Oral History of the Zombie War", author: "Max Brooks", isbn: "9780307346605", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1528312647i/8908.jpg", pages: 342, color: "#4B5043", gap: 28, tilt: -2, status: "3 stars" },
  { title: "The Last Town (Wayward Pines, #3)", author: "Blake Crouch", isbn: "1477872582", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1399508172i/20423680.jpg", pages: 294, color: "#6F4132", gap: 28, tilt: 3, status: "5 stars" },
  { title: "Strange Pictures", author: "Uketsu", isbn: "9780063433090", coverUrl: "/images/library/covers/strange-pictures.jpg", pages: 240, color: "#92C26B", gap: 26, tilt: -2, status: "4 stars" },
  { title: "Wayward (Wayward Pines, #2)", author: "Blake Crouch", isbn: "1477808701", pages: 298, color: "#936155", gap: 28, tilt: -2, status: "5 stars" },
  { title: "Pines (Wayward Pines, #1)", author: "Blake Crouch", isbn: "1612183956", pages: 307, color: "#233C49", gap: 28, tilt: 2, status: "4 stars" },
  { title: "Healing Through Submission: A Faith Testimony", author: "Kirstin Aure", isbn: "", coverUrl: "https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1739424248i/227958662.jpg", pages: 69, color: "#3A5F73", gap: 22, tilt: 2, status: "Finished" },
  { title: "Witchcraft for Wayward Girls", author: "Grady Hendrix", isbn: "9780593548981", coverUrl: "/images/library/covers/witchcraft-for-wayward-girls.jpg", pages: 496, color: "#4C4035", gap: 30, tilt: 2, status: "3 stars" },
  { title: "The Keeper of Happy Endings", author: "Barbara Davis", isbn: "9781542021470", pages: 416, color: "#6C5343", gap: 30, tilt: 3, status: "4 stars" },
  { title: "The Wedding People", author: "Alison Espach", isbn: "9781250899576", pages: 384, color: "#2B6F8A", gap: 30, tilt: 2, status: "5 stars" },
  { title: "Where the Forest Meets the Stars", author: "Glendy Vanderah", isbn: "9781503904910", pages: 332, color: "#20394A", gap: 30, tilt: -2, status: "5 stars" },
  { title: "Randomize (Forward collection)", author: "Andy Weir", isbn: "9781542044257", coverUrl: "/images/library/covers/randomize.jpg", pages: 28, color: "#3E1E8D", gap: 24, tilt: 3, status: "Finished" },
  { title: "Dear Debbie", author: "Freida McFadden", isbn: "9781464249624", coverUrl: "/images/library/covers/dear-debbie.jpg", pages: 327, color: "#64725F", gap: 30, tilt: 2, status: "4 stars" },
  { title: "The Divorce", author: "Freida McFadden", isbn: "9781464249631", coverUrl: "/images/library/covers/the-divorce.jpg", pages: 368, color: "#953872", gap: 32, tilt: -3, status: "3 stars" },
  { title: "Dust", author: "Hugh Howey", isbn: "1490904387", pages: 464, color: "#30353B", gap: 34, tilt: 3, status: "4 stars" },
  { title: "Shift", author: "Hugh Howey", isbn: "9780544839649", pages: 576, color: "#30353B", gap: 34, tilt: 3, status: "4 stars" },
  { title: "WOOL", author: "Hugh Howey", isbn: "9780358447849", pages: 584, color: "#30353B", gap: 34, tilt: 2, status: "4 stars" },
  { title: "The Stand", author: "Stephen King", isbn: "9780525616719", pages: 1152, color: "#3A2F2A", gap: 38, tilt: -2, status: "Finished" },
  { title: "AI Engineering: Building Applications with Foundation Models", author: "Chip Huyen", isbn: "9781098166304", pages: 534, color: "#C1BDBA", gap: 34, tilt: 2, status: "Finished" },
  { title: "Anxious People", author: "Fredrik Backman", isbn: "9781501160844", pages: 352, color: "#4ECDC4", gap: 30, tilt: 3, status: "Finished" },
  { title: "The Housemaid Is Watching", author: "Freida McFadden", isbn: "9781464228711", pages: 336, color: "#8B0000", gap: 30, tilt: -2, status: "3.5 stars" },
  { title: "The Housemaid's Secret", author: "Freida McFadden", isbn: "9780349132617", coverUrl: "https://www.freidamcfadden.com/wp-content/uploads/2025/08/cover-the-housemaids-secret.jpg", pages: 336, color: "#8B0000", gap: 30, tilt: 2, status: "3 stars" },
  { title: "The Housemaid", author: "Freida McFadden", isbn: "9781538742570", pages: 300, color: "#8B0000", gap: 28, tilt: -3, status: "4 stars" },
  { title: "Yellowface", author: "R.F. Kuang", isbn: "9780063250833", pages: 336, color: "#8B0000", gap: 30, tilt: 2, status: "4 stars" },
  { title: "The Correspondent", author: "Virginia Evans", isbn: "9780593798430", coverUrl: "/images/library/covers/the-correspondent.jpg", pages: 300, color: "#8B4513", gap: 28, tilt: -2, status: "4 stars" },
  { title: "His & Hers", author: "Alice Feeney", isbn: "9781250622198", pages: 336, color: "#C71585", gap: 30, tilt: 3, status: "4 stars" },
  { title: "Light Bringer", author: "Pierce Brown", isbn: "9780425285978", pages: 672, color: "#D4AF37", gap: 35, tilt: -2, status: "5 stars" },
  { title: "Dark Age", author: "Pierce Brown", isbn: "9780425285947", pages: 800, color: "#1C1C1C", gap: 38, tilt: 2, status: "4 stars" },
];
