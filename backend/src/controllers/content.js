import { decidePost, listHistory } from "../services/approvals.js";

import * as businesses from '../services/businesses.js';
import * as posts from '../services/posts.js';
import * as input from '../validators/content.js';

export async function createBusiness(req, res) {
  res.status(201).json(await businesses.createBusiness(input.businessInput.parse(req.body)));
}

export async function listBusinesses(req, res) {
  res.json(await businesses.listBusinesses());
}

export async function getBusiness(req, res) {
  res.json(await businesses.getBusiness(input.idParams.parse(req.params).id));
}

export async function generatePost(req, res) {
  res.status(201).json(await posts.generatePost(input.generateInput.parse(req.body)));
}

export async function listPosts(req, res) {
  res.json(await posts.listPosts(input.postFilters.parse(req.query)));
}

export async function getPost(req, res) {
  res.json(await posts.getPost(input.idParams.parse(req.params).id));
}

export function revisionHandler(schema, action) {
  return async (req, res) => {
    const { id } = input.idParams.parse(req.params);
    res.json(await posts.revisePost(id, schema.parse(req.body), action));
  };
}

export function decisionHandler(schema, action) {
  return async (req, res) => {
    const { id } = input.idParams.parse(req.params);
    res.json(await decidePost(id, schema.parse(req.body), action));
  };
}

export async function history(req, res) {
  res.json(await listHistory(input.idParams.parse(req.params).id));
}
