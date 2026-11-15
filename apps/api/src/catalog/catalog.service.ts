import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type CatalogOption,
  type CatalogResponse,
  catalogStockDate,
  type IsoDate,
} from '@bloom-builder/shared';
import type { Model } from 'mongoose';
import { byProvinceOrder } from '../delivery-zones/delivery-zones.service';
import { DeliveryZone, type LeanDeliveryZone } from '../delivery-zones/delivery-zone.schema';
import { Flower, type LeanFlower } from '../flowers/flower.schema';
import { type LeanOption, Option } from '../options/option.schema';
import { SellableStockService } from '../stock/sellable-stock.service';

function toCatalogOption(option: LeanOption): CatalogOption {
  return {
    id: option._id.toHexString(),
    name: { th: option.name.th, en: option.name.en },
    colorHex: option.colorHex,
    priceSatang: option.priceSatang,
  };
}

@Injectable()
export class CatalogService {
  constructor(
    @InjectModel(Flower.name) private readonly flowers: Model<Flower>,
    @InjectModel(Option.name) private readonly options: Model<Option>,
    @InjectModel(DeliveryZone.name) private readonly zones: Model<DeliveryZone>,
    private readonly stock: SellableStockService,
  ) {}

  /** Everything the builder needs in one request. Stock is estimated for `stockDate` (tomorrow). */
  async getCatalog(stockDate: IsoDate = catalogStockDate()): Promise<CatalogResponse> {
    const [flowers, options, zones] = await Promise.all([
      this.flowers
        .find({ isActive: true, deletedAt: null })
        .sort({ createdAt: 1, _id: 1 })
        .lean<LeanFlower[]>(),
      this.options.find({ isActive: true }).sort({ sortOrder: 1, _id: 1 }).lean<LeanOption[]>(),
      this.zones.find({ isActive: true }).lean<LeanDeliveryZone[]>(),
    ]);

    const stock = await this.stock.forFlowers(
      flowers.map((f) => f._id),
      stockDate,
    );

    return {
      flowers: flowers.map((flower) => {
        const sellableStock = stock.get(flower._id.toHexString()) ?? 0;
        return {
          id: flower._id.toHexString(),
          slug: flower.slug,
          name: { th: flower.name.th, en: flower.name.en },
          description: { th: flower.description?.th ?? '', en: flower.description?.en ?? '' },
          pricePerStemSatang: flower.pricePerStemSatang,
          colorHex: flower.colorHex,
          modelKey: flower.modelKey,
          thumbnailUrl: flower.thumbnailUrl ?? null,
          sellableStock,
          soldOut: sellableStock === 0,
        };
      }),
      papers: options.filter((o) => o.type === 'paper').map(toCatalogOption),
      ribbons: options.filter((o) => o.type === 'ribbon').map(toCatalogOption),
      deliveryZones: zones
        .sort(byProvinceOrder)
        .map((z) => ({ province: z.province, feeSatang: z.feeSatang })),
      stockDate,
    };
  }
}
