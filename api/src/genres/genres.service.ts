import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGenreDto } from './dto/create-genre.dto';
import { UpdateGenreDto } from './dto/update-genre.dto';

@Injectable()
export class GenresService {
  constructor(private readonly prisma: PrismaService){}

  async create(dto: CreateGenreDto){
    await this.ensureNameIsFree(DocumentType.name);
    return this.prisma.genre.create({data: dto})
  }

  findAll() {
    return this.prisma.genre.findMany({ orderBy: { name: 'asc' } });
  }

  async findOne(id: number) {
    const genre = await this.prisma.genre.findUnique({
      where: { id },
      include: { books: true },
    });
    if (!genre) {
      throw new NotFoundException(`Genre ${id} not found`);
    }
    return genre;
  }

  async update(id: number, dto: UpdateGenreDto) {
    await this.findOne(id);
    if (dto.name) {
      await this.ensureNameIsFree(dto.name, id);
    }
    return this.prisma.genre.update({ where: { id }, data: dto });
  }

  async remove(id: number) {
    await this.findOne(id);
    const bookCount = await this.prisma.book.count({ where: { genreId: id } });
    if (bookCount > 0) {
      throw new ConflictException(
        `Cannot delete a genre that still has ${bookCount} book(s)`,
      );
    }
    return this.prisma.genre.delete({ where: { id } });
  }

  private async ensureNameIsFree(name: string, ignoreId?: number) {
    const existing = await this.prisma.genre.findUnique({ where: { name } });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(`Genre "${name}" already exists`);
    }
  }
}
