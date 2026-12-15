"use strict";
import config from "../config/environment.js";
import { resourceModel } from "../config/resource.js";
import mongoose from "mongoose";
const { ObjectId } = mongoose.Types;

export const clientUserCheck = async (req) => {
  try {
    return Boolean(await isAdminCheck(getClientMedia, req));
  } catch (error) {
    return Promise.reject(error);
  }
};

const isAdminCheck = async (getUserInfo, req) => {
  try {
    return Boolean(await getUserInfo(req));
  } catch (error) {
    return Promise.reject(error);
  }
};

export const getUserData = (req) => {
  return new Promise((resolve) => {
    if (
      config.admin_users.split(",").indexOf(req.authUser._id.toString()) > -1
    ) {
      return resolve(true);
    } else {
      return resolve(false);
    }
  });
};

export const getClientMedia = async (req, masterDetailsId = "") => {
  try {
    const { _id: userId } = req.authUser;
    const { slug, id: mediaId, master_details_id, season_id } = req.params;
    const { setMasterDetails } = req;
    const isUserCheck = await resourceModel["client_media"]
      .find({
        user_id: new ObjectId(userId),
      })
      .lean();

    if (isUserCheck.length === 0) {
      return Promise.resolve(false);
    }
    const isGlobal = isUserCheck.filter((v) => v.is_global === true);
    if (isGlobal.length > 0) {
      return Promise.resolve(true);
    }
    const mergeMasterDetails = await Promise.all(
      isUserCheck.reduce(
        (k, v) => k.concat(Array.from(v.master_details_id, String)),
        [],
      ),
    );
    if (masterDetailsId) {
      if (mergeMasterDetails.indexOf(masterDetailsId.toString()) > -1) {
        return Promise.resolve(true);
      }
      return Promise.resolve(false);
    } else if (slug && setMasterDetails) {
      if (mergeMasterDetails.indexOf(setMasterDetails._id.toString()) > -1) {
        return Promise.resolve(true);
      } else {
        return Promise.resolve(false);
      }
    } else if (master_details_id) {
      if (mergeMasterDetails.indexOf(master_details_id.toString()) > -1) {
        return Promise.resolve(true);
      } else {
        return Promise.resolve(false);
      }
    } else if (mediaId) {
      let media;
      media = await resourceModel["sho_movies"].findById(mediaId).lean();
      if (!media) {
        media = await resourceModel["sho_series_episodes"]
          .findById(mediaId)
          .lean();
      }
      if (!media) {
        media = await resourceModel["misc_sho_details"]
          .findById(mediaId)
          .lean();
      }
      if (!media) return Promise.resolve(false);
      if (mergeMasterDetails.indexOf(media.master_details_id.toString()) > -1) {
        return Promise.resolve(true);
      } else {
        return Promise.resolve(false);
      }
    } else if (season_id) {
      const media = await resourceModel["sho_series_seasons"]
        .findById(season_id)
        .lean();
      if (!media) return Promise.resolve(false);
      if (mergeMasterDetails.indexOf(media.master_details_id.toString()) > -1) {
        req.params.master_details_id = media.master_details_id;
        return Promise.resolve(true);
      } else {
        return Promise.resolve(false);
      }
    } else {
      return Promise.resolve(false);
    }
  } catch (error) {
    return Promise.reject(error);
  }
};
