// The product list for Pinterest catalogs: /pinterest.tsv
import { list } from './products.txt.js';
export const onRequestGet = c => list(c, true);
